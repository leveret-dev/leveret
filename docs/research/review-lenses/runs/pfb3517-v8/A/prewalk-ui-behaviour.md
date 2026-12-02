> Pre-walk by a quick scout. Not complete, possibly wrong, and no limit on where the reviewer looks.

Lens touches an operated surface: the DNS Proxy checkbox on the DNSBL page, and the `pfb_dns_proxy` CLI. The Python daemon itself has only a CLI (argparse), no screen.

- `src/usr/local/www/pfblockerng/pfblockerng_dnsbl.php:2873-2895` - DNS Proxy checkbox and long help text. Help claims: Resolver interfaces become Localhost, SSL/TLS turned off, `server:` clause added, ports 5353/5354 reserved, restore on disable or removal, HA sync caveat. Check each claim against the code that does it.
- `src/usr/local/www/pfblockerng/pfblockerng_dnsbl.php:76` - checkbox initial state from `PfbConfig::read('dnsbl/pfb_dns_proxy')` via `pfb_cfg_toggle_read`.
- `src/usr/local/www/pfblockerng/pfblockerng_dnsbl.php:851-870` - save path: config lock, `$input_errors` busy message, re-read after policy upgrade. Check what the user sees on lock failure and whether input is kept.
- `src/usr/local/www/pfblockerng/pfblockerng_dnsbl.php:910` - POST `pfb_dns_proxy` filtered with `pfb_filter(..., PFB_FILTER_ON_OFF)`, `?: ''`. Unchecked box vs absent field; check the stored value round-trips.
- `src/usr/local/www/pfblockerng/pfblockerng_dnsbl.php:1028-1040` - section write, then `pfb_dns_proxy_saved` re-read under lock before `writeSection`. Ordering of leaf writes vs section write (see the comment above it).
- `src/usr/local/pkg/pfblockerng/pfblockerng.inc:12187-12194` - `pfb_dns_proxy_saved()` snapshot marker; `:3558`, `:3567` - custom_options block markers and config lock. Shown state vs real Resolver state after toggle off/on.
- `src/usr/local/pkg/pfblockerng/pfblockerng.inc:4034-4155`, `:9873` - restore paths (disable, remove, enable). Check the user is told what was restored or that restore did not happen.
- `src/usr/local/www/wizards/pfblockerng_wizard.inc:181-182` and `src/usr/local/pkg/pfblockerng/pfblockerng_install.inc:780` - other operator paths that call `pfb_dns_proxy_resolver(FALSE)` / `pfb_dns_proxy_saved()`; wizard and install must not silently change Resolver settings.
- `src/usr/local/pkg/pfblockerng/pfblockerng_extra.inc:1416-1420` - registered key `dnsbl/pfb_dns_proxy_saved` (base64 JSON). Format and read path must match the writer.
- `src/usr/local/pkg/pfblockerng.xml:50-53` - service entry `pfb_dns_proxy` with status command `isvalidpid('/var/run/pfb_dns_proxy.pid')`, description "(experimental)". Service status shown in the UI vs real process.
- `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:670-697` - `parse_args`: `--upstream` validated (`parser.error`), `--listen` repeatable, `--no-module`, `--user`. Errors go to argparse stderr; check the help strings match behaviour (e.g. `--listen` default 127.0.0.1, `--timeout` 5).
- `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:707-770` - `serve()` and `main()`: a bind failure on every address, a missing user, or a DoT config error each print or log one line; check the operator sees each outcome and the exit code matches (`main` returns 1 only for DropError/ListenError).
- `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:~745` - DoT off path logs "DNS over TLS is off, serving plain DNS only" while the UI help promises DoT is served with the Resolver's certificate. Check the message and the UI agree.
- `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:80` - log lines go to `sys.__stderr__` as `pfb_dns_proxy <level>: msg`; the level and text the operator reads.
- `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py` - the upstream-block detection socket; `serve()` logs "upstream-block detection is off" on bind failure, so the operator has a degraded mode with only a log line.
- `tests/dns_proxy/` - look for any test that asserts the CLI help text, the log line wording, or the DoT-off message against the UI help text. Vacuous assertions here are in scope for this lens.

Likely defect (unverified): the help text says the Listen Port "must be neither 5353 nor 5354" and that the Resolver "also listens on port 5353", but the DoT-off log line and the `--port` default of 53 are not checked against that help. Verify the port check in the PHP save path (around `pfblockerng_dnsbl.php:851-910`) before trusting it.
