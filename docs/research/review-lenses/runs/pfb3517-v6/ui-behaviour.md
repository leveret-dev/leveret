# Lens `ui-behaviour` — pfBlockerNG#3517 (Python part), discovery stage

## Does the lens apply?

The Python part adds no screen or form. It does add three things a person operates or reads, and the lens was
applied to those only:

1. the command line of `pfb_dns_proxy.py` (flags, `--help`, exit codes, the one-line exit message);
2. the operator log it writes (`dns_proxy.log` through `daemon -o`, all lines from `unbound_shim._log`);
3. the process state that the GUI displays as "running" (Status > Services row, widget, apply convergence), which
   the PHP side derives from the pidfile of the launched process.

The pre-walk scout judged that the lens does not apply at all. I disagree for the three surfaces above; its list
added no file I had not read.

Paths below are relative to the checkout. `P` = `src/usr/local/pkg/pfblockerng/dns_proxy`.

## Candidates

| # | Reach | Confidence | Where | What is wrong | Scenario | Consequence | Reasoning / what would settle it |
|---|---|---|---|---|---|---|---|
| 1 | supported | likely | `P/pfb_dns_proxy.py:723-758` (no readiness signal), other side `pfblockerng.inc:4061`, `:12226`, `pfblockerng.xml:52` | "Running" is shown for a proxy that serves nothing. The only state the GUI reads is the pidfile `daemon -p` writes for its child, which is `pfb_python.sh` (it `exec`s Python). The pid is valid from the instant the shell starts: before the `pkg query` calls, before any bind, before `boot()` loads the lists. The Python side publishes nothing when it is actually listening (`on_ready` is unused in production; the "listening on" line goes only to the log). | Module boot fails (bad ini, `init_standard()` false, missing `pfb_unbound.py`), or no address binds. Python exits 1; `daemon -r -R 5` relaunches every 5 s. Each relaunch holds a live pid for the whole start-up time. | Status > Services and the widget show the proxy as running (or flapping), `pfb_dns_proxy_await_running()` reports the apply as converged, while LAN DNS is down. The failed state is displayed as the healthy one. | Traced both sides by reading; not run on FreeBSD. Settle: on a box, break `pfb_unbound.ini`, apply, watch `isvalidpid('/var/run/pfb_dns_proxy.pid')` over 30 s. |
| 2 | supported | sure | `P/pfb_dns_proxy.py:230-239`, `:729-733`, `:696-704` | Degraded states are indistinguishable from the healthy one outside the log. A skipped `--listen` address, DoT off (certificate missing, unusable or passphrase-protected), DoT bound nowhere, and upstream-block detection off (`:749`) each produce one log line and an otherwise normal process, exit code and pidfile. | Resolver saved on LAN + DoT. LAN address changed since the last apply, or the certificate was deleted. Loopback always binds, so the proxy never exits. | GUI shows the service running and DNSBL converged; LAN clients get no DNS, or DoT clients get connection refused. Nothing in the GUI says so (see #3: the log is not in the GUI either). The PR body states the skip policy as intended; the missing display of the state is the candidate. | Read end to end. |
| 3 | default | sure | `P/unbound_shim.py:78-80`, `P/pfb_dns_proxy.py:378`, `:468`; other side `src/usr/local/www/pfblockerng/pfblockerng_log.php:76-78` | Every message the proxy writes (start-up line, skipped addresses, DoT off, SERVFAIL causes, tracebacks from the module's `operate()`) goes to `sys.__stderr__`, so to `dns_proxy.log`. That file is not in the Log Browser's file list (`py_error.log` is). In Unbound-hosted mode a module exception surfaces through Unbound's log; in proxy mode `resolve()` catches it and writes the traceback only to `dns_proxy.log`. | DNSBL module raises on a query in proxy mode. | Client gets SERVFAIL; the operator finds nothing in any log the GUI shows and must use a shell. | Log-browser side is PHP (out of scope) but it is the consumer of this output. Confirmed `dns_proxy.log` appears in no `*.php` list. |
| 4 | default | sure | `P/unbound_shim.py:80` | Log lines carry no timestamp: `pfb_dns_proxy warning: ...`. `daemon -o` adds none either (only its syslog mode does). `ensure_stderr_sink()` does use `%(asctime)s`, but only for the module's fallback logger. | Any warning, e.g. "no reply from Unbound for X A". | The operator cannot tell when an event happened, nor match it to `dnsbl.log` or the Resolver log; the log is unrotated, so old and new lines are indistinguishable. | Read. `daemon(8)` behaviour from memory of the FreeBSD man page. |
| 5 | latent | sure | `P/pfb_dns_proxy.py:223-225` | The reason shown for a bind failure is wrong when the address does not resolve. `socket.gaierror` is an `OSError` whose `errno` is an EAI code, and the code feeds it to `os.strerror()`. | `--listen 192.0.2.300` (or any non-address). Ran it on Linux: `cannot listen on 192.0.2.300:0: Unknown error -2`. On FreeBSD `EAI_NONAME` is 8, and `strerror(8)` is `Exec format error`. | The operator is told a false cause. | Linux run confirmed the mechanism; the FreeBSD value 8 is from memory of `netdb.h`. The PHP side filters with `is_ipaddr`, so it needs a hand-run or a future caller. |
| 6 | latent | sure | `P/pfb_dns_proxy.py:673`, `:220-226`, `:768` | `--port` has no range check. A value above 65535 raises `OverflowError` in `bind()`, which is not an `OSError`, so it is neither skipped nor turned into the one-line message: a traceback, and under the supervisor a relaunch every 5 s. | `--port 70000`. Ran `bind('127.0.0.1', 70000)`: `OverflowError bind(): port must be 0-65535.` | Traceback instead of `pfb_dns_proxy: ...`; contradicts the docstring's "logged as a warning and skipped / exits 1 with the reason". Negative values behave the same. | PHP clamps the port to 1..65535, hence latent. |
| 7 | latent | likely | `P/pfb_dns_proxy.py:673`, `:213-219` | `--port 0` is accepted and each `--listen` address gets a different ephemeral port; the help text says "client-facing UDP and TCP port (53)". | `--listen 127.0.0.1 --listen ::1 --port 0`. | The proxy serves on ports nobody asked for; only the log line says which. Tests use this on purpose (`tests/dns_proxy/test_no_module.py:255`), so it is a test seam exposed as valid operator input. | Read plus the run above. |
| 8 | latent | sure | `P/pfb_dns_proxy.py:678` | `--timeout` accepts `nan`, `0`, negative and `inf`. `parse_args(['--timeout','nan'])` and `'-1'` both pass. | `--timeout 0` or `-1`: every `wait_for` expires at once. | Every forwarded query is answered SERVFAIL with a "no reply from Unbound" line that blames Unbound. `inf` removes the bound the docstring promises. | Parse confirmed by run; the SERVFAIL effect is by reading `_forward_udp` / `_TcpUpstream`. Behaviour of `wait_for(nan)` not checked. |
| 9 | latent | sure | `P/pfb_dns_proxy.py:672`, `:210-213`, `:725` | `--listen ''` is accepted (`['']` is truthy, so the default is not applied) and binds the IPv4 wildcard. | `--listen ""` (an empty shell variable in a hand-written command). Ran `bind('', 0)`: bound `0.0.0.0`. | The proxy listens on every IPv4 address although none was named. The project's own note says a wildcard UDP socket cannot answer from the queried address, so multi-homed clients get replies from the wrong source. The log shows `listening on :53`. | Confirmed by run. |
| 10 | default | sure | `P/pfb_dns_proxy.py:225`, `:750` | Addresses are displayed as `host:port` without brackets for IPv6: `listening on ::1:53`, `cannot listen on fd00::1:53`. | Any IPv6 listen address; `::1` is always one. | Ambiguous display: `fd00::1:53` reads as an address. `parse_hostport` accepts the bracket form, so the program prints a form it would not unambiguously read back. | Read. |
| 11 | supported | likely | `P/pfb_dns_proxy.py:505-513`, `:553-554`, `:567-571`, `:587-588` | The overload state is announced once and never cleared in the log. The flag resets only when the count reaches zero, so on a box that always has one TCP client (or one UDP query in flight) later bursts are never logged. No line says the overload ended, although the message says "until the clients drain". | A DoT resolver keeps one connection open permanently; the cap is hit on Monday and again on Friday. | The log shows one overload line from Monday; Friday's refusals are invisible. With #4 the operator cannot even date the one line. | Read. Documented as "one log line per burst"; "burst" silently means "until fully idle". |
| 12 | supported | likely | `P/pfb_dns_proxy.py:350`, `:362` (outside lens) | One warning line per query that Unbound does not answer, with no rate limit, into a log the PR says is not rotated. The other overload paths were deliberately limited to one line. | Unbound is down or restarting on a busy network; clients retry. | `dns_proxy.log` grows by one line per query; `/var/log` on pfSense is often a RAM disk. | Read. Size of the effect not measured. |
| 13 | supported | suspicion | `P/pfsense_dot.py:102-113`, `P/pfb_dns_proxy.py:696-704` (outside lens) | Only `load_cert_chain()` is inside the `try`. An `OSError` from `TemporaryDirectory()`, `os.open()` or `write()` (`/tmp` full or read-only) is not a `DotConfigError`, so `_dot_setup()` does not catch it and `main()` does not either. | `/tmp` full when the proxy starts with `--dot`. | Traceback and exit; the supervisor relaunches every 5 s with plain DNS down as well. This is exactly what the docstring says a DoT problem must not do. | Settle: run `server_context()` with `TMPDIR` pointing at a read-only directory. Cleanup errors on `__exit__` have the same path. |
| 14 | supported | suspicion | `P/pfsense_dot.py:50-59` | A CA reference that does not resolve, or a loop, ends the chain silently. | Certificate whose `caref` names a CA deleted from the Certificate Manager. | DoT is served with an incomplete chain and no log line; strict clients fail validation while everything reports DoT as on. | Read. pfSense's own chain builder may do the same; not checked. |
| 15 | supported | suspicion | `P/pfsense_dot.py:112-113` | The DoT error shows the raw OpenSSL text, e.g. `[SSL] PEM lib (_ssl.c:NNNN)` for a key that does not match. | Certificate entry whose key does not belong to it. | The operator learns that DoT is off but not what to change; the other DoT messages name the setting. | Exact text depends on the OpenSSL build; from memory. |
| 16 | latent | suspicion | `P/pfb_dns_proxy.py:179-183`, `:690` | `parse_hostport` checks the port only. `--upstream ':5353'` is refused, but any host text passes, and a failure to reach it is reported per query as "no reply from Unbound". | `--upstream localhots:5353`. | The process starts, logs `listening on ...; upstream localhots:5353` and answers SERVFAIL to everything; the message blames Unbound's silence, not the address. | Read. `isdigit()` also lets Unicode digits through to `int()`; harmless. |

## Inventory

Second look marked `[2]`.

| Row | Data source / refresh | Obl. 1 shown = held | Obl. 2 sent = entered | Obl. 3 input lost | Obl. 4 conditions | Obl. 5 outcome | Obl. 6 both sides agree | Obl. 7 operable |
|---|---|---|---|---|---|---|---|---|
| `--listen` | rc script, baked at apply | fails: #10 | fails: #9; duplicates give a misleading "address in use" (PHP dedups) | n/a | fails: #2 | fails: #5 | holds: PHP sends valid unscoped addresses, `escapeshellarg` (read `pfb_dns_proxy_listen`) `[2]` | n/a |
| `--port` | `unbound/port`, clamped in PHP | holds: log shows the bound port | fails: #6, #7 | n/a | n/a | fails: #6 | holds for PHP's 1..65535 `[2]` | n/a |
| `--upstream` | constant `127.0.0.1:5353` | holds | fails: #16 | n/a | fails: #16 | holds: bad form is an argparse error, exit 2 | holds `[2]` | n/a |
| `--module-dir` | constant | holds | holds: `abspath`, then `chdir` | n/a | fails: boot failure is #1 | holds: traceback on real stderr (`boot()` restores it), exit 1 `[2]` | holds | n/a |
| `--timeout` | default 5 | holds | fails: #8 | n/a | fails: #8 | fails: #8 | PHP never passes it | n/a |
| `--dot`, `--pfsense-config` | snapshot `enablessl` present | fails: #2, #14 | holds: `tlsport` falls back to 853 as pfSense does (assumed: pfSense behaviour not read) | n/a | fails: #2, #13 | fails: #15 | holds | n/a |
| `--user` | constant `unbound` | holds | holds: `''` and unknown names give `DropError` before any bind (read `:723`) `[2]` | n/a | holds | holds: one line, exit 1 | holds | n/a |
| `--no-module` | not passed by PHP at this head | holds | holds | n/a | holds | holds | unexamined: no PHP caller found | n/a |
| `--help` / module docstring | static | holds: defaults in help match the code (53, 127.0.0.1:5353, /var/unbound, 5) `[2]` | n/a | n/a | n/a | n/a | n/a | English only, as the rest of the package's CLI |
| Passphrase prompt (must not exist) | OpenSSL callback | n/a | n/a | n/a | holds: the callback raises, CPython re-raises the callback's own exception (from memory of `_ssl.c`; a test covers it) `[2]` | holds: one error line | n/a | n/a |
| Exit message and code | `main()` | holds for `DropError`, `ListenError` | n/a | n/a | fails: #6, #13 give tracebacks | holds otherwise | supervisor restarts on any exit (assumed, `daemon -r`) | n/a |
| "listening on" line | bound sockets | fails: #10; otherwise lists what was bound, DoT marked | n/a | n/a | fails: no line names DoT or the observer as off when binds fail everywhere | n/a | not consumed by code | n/a |
| Warning and error lines | `shim._log` | fails: #4 | n/a | n/a | fails: #11, #12 | n/a | fails: #3 | n/a |
| Running state (pidfile) | `daemon -p` | fails: #1 | n/a | n/a | fails: #1, #2 | n/a | fails: #1 | n/a |

## Outside my lens

- #12 and #13 above are outside the lens and filed as candidates.
- The observer's "malformed report" warning fires once per process lifetime; later ones are silent by design.

## Not checked

- Whether a client-controlled query name can put control characters or newlines into a log line (`dnswire` name
  text form not read).
- The GUI checkbox, its help text, notices and the widget beyond what the rows above cite: PHP, out of scope.
- `tests/dns_proxy/`: searched only for `parse_args` use; no test asserts the CLI edge cases in #5 to #9.
- Nothing was run on FreeBSD. `daemon(8)` details (#1, #4) and the FreeBSD `EAI_NONAME` value (#5) are from memory.
- `pfb_upstream_observer.py`, `dnswire.py`, `proxyv2.py`: no person-facing surface found by search; not read whole.
