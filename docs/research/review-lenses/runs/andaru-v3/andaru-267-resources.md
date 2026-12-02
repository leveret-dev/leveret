# andaru#267 — lens: resources (bounds and lifetime) — discovery candidates

Nothing was run; all findings come from reading `git diff base pr` and the surrounding code. miniupnpd's own
source was not available (blind rules, no network), so every claim about miniupnpd internals is marked as such.

## 1. Candidates

| # | Impact | Reach | Sure? | Where | What is wrong |
| --- | --- | --- | --- | --- | --- |
| R1 | Medium | hostile (one LAN client) / supported (busy LAN) | likely | `internal/engine/upnp_api.go:104` (`readFileNoFollow(path, 4<<20)`), `internal/generation/upnp.go:74-93` | The status file is capped at 4 MiB, but the number of mappings is not capped anywhere. Above roughly 13k–32k mappings the status API answers 503 permanently. |
| R2 | Medium | default | likely | `internal/engine/upnp_api.go:92-101`, `cmd/andaru/wgstatus.go:59-63,86` (shared `writeStatusFile`, new caller `cmd/andaru/upnpstatus.go:29`) | A cancelled or timed-out status request leaks an `upnp-status-*.json` file in the state directory, and leaves the root realize unit running. Nothing ever removes the file. |
| R3 | Medium | default | likely (netfilter behaviour) | `packaging/systemd/andaru-upnp.service:18`, `internal/generation/upnp.go:224-233`, `internal/render/nft.go:278` | "Clear all mappings", a stop and a restart remove the DNAT rules but not the conntrack entries they created. Established flows keep being forwarded, against the stated "a stopped miniupnpd leaves no mapping behind". |
| R4 | Medium | default | suspicion | `internal/render/upnp.go:110-150` (no lifetime or cleanup option rendered) | Mappings are only ever added: nothing expires a UPnP IGD mapping whose client left. A stale mapping keeps forwarding a WAN port to an address DHCP may hand to another host. |
| R5 | Medium | supported (uplink faster than 4.29 Gbit/s) | suspicion | `internal/render/upnp.go:128-133`, `internal/config/schema.json` (`downloadKbps`/`uploadKbps` `maximum: 100000000`) | `bitrate_down`/`bitrate_up` are rendered in bit/s up to 1e11, but UPnP reports them in a `ui4` field (max 4,294,967,295). Values above 4,294,967 kbps do not survive. |
| R6 | Low | supported | sure (unit file) | `packaging/systemd/andaru-upnp.service:9,19-20` | `Restart=always`, `RestartSec=5s`, `StartLimitIntervalSec=0`: a miniupnpd that can never start is retried every 5 s forever, with no backoff and no cap. |
| R7 | Medium | supported / hostile | suspicion | `internal/generation/upnp.go:38-45`, `cmd/andaru/realize.go:59-69` (10 s tool limit) | Disabling the service runs a blocking `systemctl stop` under the realizer's 10 s per-tool limit. A slow stop fails the whole apply. |
| R8 | Low | hostile / supported | suspicion | `internal/engine/upnp_api.go:55-84,74` (`upnpWait` 40 s), `internal/generation/upnp.go:229` | Clear can take up to 80 s for one request, and reports 502 for a restart that systemd still completes. |
| R9 | Low | hostile / supported | likely | `internal/generation/upnp.go:82-91,183-200`, `cmd/andaru/wgstatus.go:34-43` | Each status poll reads the whole chain twice into memory without a size bound, every 15 s per open tab, with no single-flight. |
| R10 | Low | supported | suspicion | `internal/render/upnp.go:163-165`, `internal/config/schema.json` (`description` `maxLength: 256`) | An ACL description is limited in code points, but lands in a config line that miniupnpd reads in bytes. A 256-character description can be 1,026 bytes. |
| R11 | Low | default | likely | `web/src/screens/UpnpScreen.tsx` (mappings `<Table>`, `status.mappings.map`) | The mappings table renders every row, on every 15 s poll, with no cap or paging. |
| R12 | Nit | default | sure | `internal/engine/upnp_api.go:34` | `HEAD /api/v1/status/upnp` runs the full realize unit and both nft listings to return no body. |

### Scenario and reasoning per candidate

**R1 — 4 MiB status cap versus an unbounded mapping count.**
- Range, from the code: an `allow` rule renders external ports `1024-65535` (`internal/render/upnp.go:166`), so
  64,512 ports × 2 protocols = 129,024 possible mappings. The golden's own example ACL allows a /24 on
  `1024-65535`. No option limits mappings per client or in total.
- Cost per mapping in the status JSON: about 130 bytes without a description, about 330 bytes with a long one
  (control bytes become U+FFFD, 3 bytes each). 4 MiB therefore holds about 32,000 mappings without descriptions
  and about 12,700 with them. The real maximum is 4 to 10 times larger.
- At the limit: `io.LimitReader` truncates silently, `json.Unmarshal` fails, and the handler answers
  `503 STATUS_UNAVAILABLE`. It stays that way until the table shrinks.
- Sequence: with secure mode on, one LAN client maps every port in the allowed range to its own address (it is
  allowed to). The status API then fails on every poll. In the UI, `serviceActive` falls back to `false` when no
  status was ever loaded (`statusResource.data?.status.serviceActive ?? false`), so the Clear button is gated off
  exactly when it is needed. The clear API itself still works (it ignores a status error).
- A linear `prerouting_upnp` chain of that size is also walked by every new connection to a local address on any
  interface (`fib daddr . iif type local jump prerouting_upnp` names no interface).
- What settles it: load 40,000 rules into `prerouting_upnp` and call the status API.

**R2 — leaked status file and orphaned realize unit.**
- `runtime()` creates `upnp-status-*.json`, defers `os.Remove(path)`, and runs `systemd-run --wait` under the
  request context plus 40 s.
- When that context ends early (the browser navigates away or aborts the poll, or the 40 s pass), Go kills the
  `systemd-run` client. The transient unit is not stopped by that: it runs on, up to `RuntimeMaxSec=180`.
- The engine then removes the file. `writeStatusFile` checked the path with `Lstat` *before* the read and accepts
  "does not exist"; after the read it renames its temp file onto the path. The file is created again, after its
  owner has gone. No code lists or removes `upnp-status-*.json` at start-up (searched: only the create sites).
- Each leaked file is as large as the status (up to tens of MB with R1's counts), in the engine's persistent state
  directory, and one can be added per poll.
- The helper and the pattern are older (`wg-status`, `ipsec-status`, `openvpn-status`). This change adds a caller
  whose run time and size LAN clients control, and a 15 s poll in the UI. Worst-case time of one status run is
  3 tools × 30 s (`runBounded`) = 90 s, which exceeds the engine's 40 s.
- What settles it: cancel a status request while `nft` runs (a slow `nft` stub is enough) and list the state directory.

**R3 — conntrack entries outlive the mappings.**
- The forward chain starts with `ct state established,related accept` (`internal/render/nft.go:278`). The upnp
  accept only matters for the first packet.
- `ExecStopPost=nft destroy table inet miniupnpd` and the clear verb (`systemctl restart`) remove rules only. No
  path in the diff deletes conntrack entries (searched `conntrack` in `internal/generation`, `internal/render`,
  `packaging`: nothing).
- Sequence: a host holds a mapping with a live inbound TCP or steady UDP flow. The administrator clicks "Clear
  every mapping", or tightens the ACL (the design says "a restart is what makes a tightened ACL take effect on
  mappings already granted"), or disables the service. The flow continues for as long as it has traffic.
- The same applies when the service is disabled: the generation drops the mark and accept lines, and the
  established rule still admits the old flows.
- What settles it: in `TestUPnPInNamespace`, keep a connection open, destroy the table, and send more data.

**R4 — nothing expires a mapping.**
- The rendered file sets no `clean_ruleset_interval`, `clean_ruleset_threshold`, `min_lifetime` or `max_lifetime`.
  From memory of miniupnpd: the unused-rule cleaner is off by default, and a UPnP IGD mapping with lease
  duration 0 is permanent. I could not check Fedora's 2.3.10 defaults.
- The only things that end a mapping are the client's own delete, a restart caused by a changed
  `miniupnpd.conf`, a manual clear, or a reboot. The design relies on "an apply that does not change the file
  keeps the mappings", so on a stable box mappings accumulate for the whole uptime.
- Consequence beyond growth: a client that left keeps its WAN port open to its old address. When DHCP gives that
  address to another host, that host receives the forwarded port (the forward accept names interfaces, not hosts).
- What settles it: miniupnpd 2.3.10's defaults for the options above, and whether it expires IGD leases without a
  lease file.

**R5 — bitrate does not fit `ui4`.**
- Schema range: 1 to 100,000,000 kbps. Rendered as `kbps*1000`: 1,000 to 100,000,000,000 bit/s. Go's `int` holds
  it; the web form sends a JS number, which also holds it.
- UPnP's `NewLayer1DownstreamMaxBitRate`/`UpstreamMaxBitRate` are `ui4`. Every value above 4,294,967 kbps
  (about 4.29 Gbit/s) exceeds it: a 10 Gbit/s uplink entered as 10,000,000 kbps renders `bitrate_down=10000000000`.
- From memory, miniupnpd parses the option into an `unsigned long` and prints it with `%lu`, so on x86-64 it
  reports an out-of-range `ui4`; a client that parses 32 bits wraps it (10 Gbit/s reads as about 1.41 Gbit/s) or
  rejects the answer.
- The stated maximum (100 Gbit/s) is therefore not a value the protocol can carry.
- What settles it: miniupnpd's `upnpsoap.c` (`GetCommonLinkProperties`) and a query against a rendered 10 Gbit/s config.

**R6 — unbounded restart loop.**
- Each cycle runs `nft -f upnp.nft` (delete and recreate the table), starts miniupnpd, runs
  `nft destroy table`, and logs several journal lines: 17,280 cycles a day.
- It is reached whenever a listen interface has no address for long: an unplugged LAN port, a VLAN parent that is
  down, or a config miniupnpd refuses (for example after an image update changes the option set).
- The PR rejected "a miniupnpd that never starts is only visible as not running" as a visibility issue; the cost
  of the loop itself (journal volume, a process spawn and two netlink transactions every 5 s, forever) is not
  bounded by anything. `RestartSteps`/`RestartMaxDelaySec` would bound it.
- Side effect: while the unit is between attempts, `r.active()` is false, so every unrelated apply issues another
  `restart --no-block` (`internal/generation/upnp.go:32`).

**R7 — blocking stop under a 10 s limit.**
- `stop` is the one action sent without `--no-block`. The realizer's `Run` gives every tool 10 s (25 s only for
  `andaru-addon-*` units). The unit sets no `TimeoutStopSec`, so systemd waits up to its default 90 s.
- If miniupnpd takes more than 10 s to exit (from memory it removes its rules one by one on shutdown; with R1's
  counts that is tens of thousands of netlink transactions), `systemctl` is killed, `upnp()` returns an error, and
  `settle` fails the apply, although the stop job goes on and succeeds.
- The design goal stated for start ("rather than failing the apply") is not met for stop.
- What settles it: time `systemctl stop` with a large table.

**R8 — clear: time bound and outcome.**
- `clearMappings` first calls `runtime()` (up to 40 s, and two full chain listings it only uses for one boolean),
  then `clear` (another 40 s). One request can hold a connection for 80 s.
- The restart is blocking. Its stop phase has R7's cost. When the 40 s pass, the engine answers
  `502 UPNP_CONTROL_FAILED` and writes a failed audit row, while systemd finishes the restart and the mappings are
  in fact cleared. The audit record then says the opposite of what happened.
- The same happens when miniupnpd is restarted but exits at once (no listen address yet): the mappings are gone,
  the answer is 502.

**R9 — unbounded listings per poll.**
- `runBounded` bounds time (30 s) but not output: `exec.Cmd.Output()` buffers everything. The
  `--debug=netlink` listing prints every expression of every rule (several hundred bytes each); at 129,024 rules
  that is on the order of 100 MB, then copied by `string(debug)` and split.
- The JSON listing is parsed fully as well. Both run in a root process, per poll, per open tab (15 s interval),
  and the unit name carries a timestamp precisely so that runs do not wait for each other.
- The two listings are not one snapshot. Handles are never reused, so the only effect is a missing description.

**R10 — description length in code points versus bytes.**
- JSON Schema `maxLength: 256` counts code points. With 4-byte characters the rendered line is
  `"# "` + 1,024 bytes. If miniupnpd reads lines into a 1,024-byte buffer (my recollection of `options.c`), the
  tail of the line is parsed as a separate line: a parse error at best.
- The tail can only be the last bytes of one multi-byte character, so I see no way to smuggle a permission line.
- What settles it: the buffer size and the over-long-line behaviour in miniupnpd 2.3.10's `readoptionsfile`.

**R11 — UI table.** With R1's counts below the 4 MiB cap (up to about 30,000 rows) the page builds every row
and a host-name `Map` again on each poll. Slow page, no wrong result.

**R12 — HEAD.** Cost only.

## 2. Inventory

Obligations: O1 quantitative statements, O2 unit of the bound, O3 at the limit, O4 release, O5 growth,
O6 representation, O7 multiplicity.

| Resource or statement | Owner / bound / end | Verdict |
| --- | --- | --- |
| miniupnpd process (`andaru-upnp.service`) | systemd; ends on stop, on a removed conf | O4 holds on the normal paths: `stop` when the file goes, `ConditionPathExists` stops the retry loop once the file is gone. O3/O5 fail for the retry loop (R6). Stop time unbounded against the 10 s caller (R7). |
| `table inet miniupnpd` | unit; `ExecStopPost` destroys it; `ExecStartPre` recreates it | O4 holds for rules: destroyed on stop, on crash (`ExecStopPost` runs on failure too) and recreated on every start. Does not hold for the conntrack state the rules created (R3). |
| Mappings (rules in `prerouting_upnp`) | miniupnpd; bound = port space 129,024; end = client delete, restart, clear | O5 fails (R4). O2/O3: no count limit, and every consumer is sized for far fewer (R1, R9, R11). |
| Conntrack entries of mapped flows | kernel; ended by nothing in this change | O4 fails (R3). |
| Mark bit `0x40000000` | per packet, set in NAT prerouting | Holds: a packet mark, not a conntrack mark, so nothing is retained. Collision with other mark users: outside my lens. |
| `upnp-status-*.json` in the state directory | engine; `defer os.Remove` | O4 fails on cancellation and timeout (R2). Holds on success and on a realize error that returns before the rename. |
| `.status-*` temp file | realize; `defer os.Remove`, renamed on success | Holds, except when the unit is killed at `RuntimeMaxSec` between create and rename (window of a write; not reported separately). |
| Transient unit `andaru-realize-upnp-status-<ns>` | systemd; `RuntimeMaxSec=180`, `--collect` | Bounded in time. Not bounded in number: one per poll, not stopped when the engine gives up (R2, R9). |
| Status payload limit 4 MiB | engine | O1/O2/O3 fail (R1): unit is bytes, cost is mappings, truncation is silent. |
| `upnpWait` 40 s | engine, per call | O7 fails for clear: two calls, 80 s (R8). Smaller than realize's own worst case of 90 s for status (R2). |
| `runBounded` 30 s per tool | realize | Time holds. Output size is not bounded (R9). |
| Realizer `Run` 10 s per tool | realize | Holds for `restart --no-block`, `start --no-block`, `is-active`. Not sound for the blocking `stop` (R7). |
| nft outputs held in memory (JSON and debug) | realize process; freed at exit | O2 fails: no size bound (R9). |
| Audit row for clear | audit store; existing budgets (`generalBudget` 80,000) | Holds: one row per clear, category general, pruned by the existing retention. `finish` is called on both exits after `beginAudit`. |
| Audit layout v4 migration | runs once at open, rebuilds `events` | Holds for cost: one rebuild of at most 100,000 rows. The v3 → v4 path now reuses `migrateAuditV2` (`version >= 1 && version < LayoutVersion`); correctness of that reuse is outside my lens. |
| `upnp_changes` table | config store; one row per saved version | Holds as for the sibling tables: it is in `changeTables`, so whatever prunes versions sees it. Not checked further (see below). |
| Schema bounds: `listenSegments` ≤ 16, `acl` ≤ 64, `externalAddress` ≤ 15, `address` ≤ 18, `ports` ≤ 11, `stun.host` ≤ 253 | config | Hold: "255.255.255.255/32" is 18 characters, "65535-65535" is 11. `description` ≤ 256 is in the wrong unit (R10). |
| `downloadKbps`/`uploadKbps` ≤ 100,000,000 | config, rendered ×1000 | O6 fails (R5). No Go overflow: 1e11 fits `int` on 64-bit. |
| Validation errors capped at 100 | `validateUPnP` | Holds: at most 16 + 64×3 + a few messages, capped. |
| `upnpTaken` spans and `deny` lines | renderer | Holds: one span per forward, per rule port, per listener; port groups cannot nest (`internal/config/policy.go:215`), so the depth-8 recursion cannot fan out. Spans are not merged, only exact duplicates removed, so the line count equals the number of distinct spans; bounded by the config maxima. |
| UUID from SHA-256 of the segment ID | renderer | Holds: fixed size, stable. |
| `unescapeUserdata` | parser | Holds: index check `i+3 < len(s)` covers `s[i+2:i+4]`; output is at most 3× the input. |
| Parsed ports and counters (`int`, `uint64`) | parser | Hold: nft prints 16-bit ports and 64-bit counters. JSON numbers above 2^53 lose precision in the browser (`packets`, `bytes`): not reachable in practice. |
| UI poll timer and listener (`useVisiblePoll`) | effect cleanup | Holds: `clearInterval` and `removeEventListener` on unmount; hidden tabs do not poll. |
| UI mappings table | component | No cap (R11). |
| Namespace test (`TestUPnPInNamespace`) | `newLab(t)` | Not examined beyond the test body: the lab's cleanup is in an existing helper. The test adds rules and listeners only inside the lab's namespaces. |
| `/run/andaru-upnp` (tmpfiles, 0755) | tmpfs | Holds: conf and pid file only. |
| Statement "a stopped miniupnpd leaves no mapping behind" (unit, design) | — | Fails for live flows (R3). |
| Statement "mappings survive any apply that leaves `miniupnpd.conf` unchanged" | — | Holds from the code: digest comparison, no restart. It is also why nothing bounds mapping age (R4). |
| Statement "starts are queued, the unit retries until the address is there" | — | Holds; the retry has no bound (R6). |
| Statement `listenSegments` "1..16" (design) | — | Holds: schema `maxItems: 16`, validation requires one when enabled. |
| Statement "Allowed mappings use external ports 1024-65535 only" (UI) | — | Holds: `internal/render/upnp.go:166`. |
| PR text "`TestManyForwardsValidateQuickly` missed its budget at 3.1 s" | — | Not examined: whether `validateUPnP` adds to that test's cost. It is linear in ACL and listen-segment counts, each calling `ownAddresses`. |

## 3. Outside my lens

- The mark `0x40000000` is OR-ed onto every new uplink packet to a local address; any other consumer of
  `meta mark` or of fwmark routing that compares with equality would see it.
- `fib daddr . iif type local jump prerouting_upnp` names no input interface; whether miniupnpd's own rules always
  match `iif <uplink>` decides whether LAN-side connections can hit a mapping.
- `ReadUPnPStatus` treats any `is-active` failure as "stopped" (already rejected in the PR's round 1, finding 5).
- Audit migration: v3 databases now go through `migrateAuditV2`; whether that function is correct from a v3 source.
- Clear returns 502 with a failed audit row for a restart that did clear the mappings (also listed as R8 for its
  time bound).
- `/run/andaru-upnp/miniupnpd.conf` is 0644 in a 0755 directory: readable by every local user.

## 4. Not checked

- miniupnpd 2.3.10's source: default lifetimes and rule cleaning (R4), bitrate types (R5), shutdown cost (R7),
  config line buffer (R10), and whether it limits the number of mappings itself.
- Real timings of `nft -j list` and `nft --debug=netlink list` at tens of thousands of rules.
- `newLab` and its cleanup; the web tests; `openapi.json` limits against the schema.
- Version pruning of `upnp_changes`, beyond its presence in `changeTables`.
- Whether the web client aborts in-flight polls on unmount (affects how often R2 triggers, not whether it can).
