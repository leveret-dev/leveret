# andaru#267, lens `resources` (bounds and lifetime): discovery report

Pre-walk subagent ran and its list was used as a cross-check. Nothing was executed; all verdicts come from reading
`git diff base pr` and the surrounding code. Statements about miniupnpd, systemd and nft internals rest on memory
unless a file in the checkout is cited; they were not looked up online.

## 1. Candidates

### C1. Reported bitrate overflows the UPnP `ui4` field for the upper part of the accepted range
- Reach: `supported`. Confidence: `likely` (the miniupnpd side rests on memory).
- Where: `internal/render/upnp.go:128-133` (`bitrate_down=%d` of `DownloadKbps*1000`), `internal/config/schema.json`
  `upnpService.downloadKbps/uploadKbps` (`maximum: 100000000`), design doc line 105 ("1..100000000"),
  `docs/dev/core-api.md:693`.
- What is wrong: the schema admits 1 to 100,000,000 kbps. The renderer multiplies by 1000, so the file carries up to
  100,000,000,000 bps. UPnP `Layer1DownstreamMaxBitRate`/`Layer1UpstreamMaxBitRate` are `ui4`: the largest value is
  4,294,967,295 bps, about 4,294,967 kbps. Every value above that (any link faster than about 4.29 Gbit/s, so a
  10 Gbit/s uplink at 10,000,000 kbps) does not fit.
- Scenario: operator enters 10000000 (10 Gbit/s) as download bitrate; validation accepts it; file says
  `bitrate_down=10000000000`.
- Consequence: miniupnpd keeps the value in an `unsigned long` and prints it into a `ui4` SOAP field, so clients
  receive an out-of-range number: they wrap it (10 Gbit/s reads as about 1.41 Gbit/s), clamp it or reject the answer.
  The range the spec and the schema state does not survive the representation; about 96% of it is unusable.
- Settles it: miniupnpd 2.3.10 `upnpsoap.c` `GetCommonLinkProperties` and the option parser for `bitrate_down`.
- No test covers a value near either end (tests use small values only).

### C2. Mapping count is unbounded, and the status path fails as a whole past about 10,000 to 28,000 mappings
- Reach: `hostile` (one LAN client inside an allow rule), also `supported` for a busy LAN over a long uptime (see C3).
  Confidence: `likely`.
- Where: `internal/engine/upnp_api.go:92-111` (`readFileNoFollow(path, 4<<20)`), `internal/engine/web_api.go:214-221`
  (`io.LimitReader` truncates without an error), `cmd/andaru/wgstatus.go:34-43` (`runBounded`: `Output()` with no
  size cap), `internal/generation/upnp.go:76-93`, `internal/render/upnp.go:162-176` (allow rules render as
  `allow 1024-65535 <net> <ports>`, no count limit).
- What is wrong: nothing limits how many mappings a client may create; the port space is the only bound
  (64,512 external ports times 2 protocols = 129,024 rules). The bound that exists, 4 MiB, is in bytes of the status
  file, not in mappings, and the cost of one mapping varies: about 140 bytes of JSON without a description, about
  400 with a full one (rule user data is at most 256 bytes). So the list breaks somewhere between about 10,000 and
  28,000 mappings. At the limit the file is truncated silently, `json.Unmarshal` fails, and the endpoint answers
  `503 STATUS_UNAVAILABLE`. It never returns a partial list or says "too many".
- The realizer side has no cap at all: `nft -j list chain` and `nft --debug=netlink list chain` are read whole into
  memory by a root process (the debug listing is roughly ten lines per rule), then parsed into a third copy, then
  marshalled into a fourth.
- Scenario: a client on a listen segment adds mappings in a loop (UPnP `AddPortMapping`, lease 0). After some
  thousands, `GET /api/v1/status/upnp` answers 503 on every poll.
- Consequence: exactly when the operator needs to see who holds mappings, the table shows an error. The page takes
  `serviceActive` from the status answer (`UpnpScreen.tsx`: `statusResource.data?.status.serviceActive ?? false`),
  so "Clear all mappings" may also be hidden; that depends on whether `useResource` keeps its last data on error
  (not checked). The API clear still works. Each new inbound connection to the firewall's address also walks the
  whole `prerouting_upnp` chain linearly, so 129k rules cost CPU per new connection.
- Settles it: create about 30,000 mappings in the namespace lab and read the status.

### C3. Mappings are only ever added: no cleanup interval, no lease file, permanent UPnP leases
- Reach: `default`. Confidence: `likely` (miniupnpd defaults rest on memory).
- Where: `internal/render/upnp.go:110-150` (the rendered option set has no `clean_ruleset_interval`,
  `clean_ruleset_threshold`, `min_lifetime` or `max_lifetime`), design doc lines 85-87.
- What is wrong: a UPnP IGD mapping with lease duration 0 is permanent, and miniupnpd removes unused rules only when
  `clean_ruleset_interval` is set (off by default). Secure mode lets only the creating address delete a mapping, and
  the PR states a single mapping cannot be deleted by the operator. So a mapping whose client crashed, left or never
  deletes it stays until miniupnpd restarts: a changed `miniupnpd.conf`, a reboot or "Clear all".
- Scenario: default settings, LAN with consoles, torrent clients and phones over weeks of uptime with no UPnP
  setting changed.
- Consequence: the table grows without limit toward C2's ceiling. More important, a stale mapping keeps forwarding
  the uplink port to an internal address after DHCP hands that address to another device, which is then reachable
  from the Internet on a port it never asked for. The design text "clients renew" covers recovery after a restart,
  not expiry.
- Settles it: miniupnpd 2.3.10 defaults for `clean_ruleset_interval` and how it treats `NewLeaseDuration=0`.

### C4. Restart loop has no bound and no backoff; one listen interface without an address takes the service down for all
- Reach: `supported`. Confidence: `likely`.
- Where: `packaging/systemd/andaru-upnp.service` (`StartLimitIntervalSec=0`, `Restart=always`, `RestartSec=5s`),
  `internal/generation/upnp.go:19-46`, `internal/render/upnp.go:45-63`.
- What is wrong: the loop exists to wait out the short time networkd needs to put an address up, but nothing ends it
  when the condition is permanent. miniupnpd exits when any listen interface has no address (PR body, verified by
  the author). `upnpInterfaces` keeps a listen segment when its link is "usable", which is not the same as "has an
  address now": a LAN port with no carrier usually has no static address configured by networkd.
- Scenario: two listen segments; the cable of one is unplugged, or its switch is off, at boot or later when
  miniupnpd restarts.
- Consequence: UPnP and NAT-PMP are down for the healthy segment too, for as long as the other has no address. The
  unit cycles every 5 seconds forever: 17,280 cycles a day, each running `nft -f` (table deleted and created),
  starting miniupnpd and writing several journal lines, which pushes other entries out of a size-bounded journal.
  The only signal is "not running" in the UI (round 2 finding 5, rejected as deliberate, covered visibility only,
  not the cost or the cross-segment effect). The same endless loop runs for any permanent failure: a bad option,
  a missing external interface, a STUN-less private address.
- Settles it: unplug one listen port in the lab and watch `systemctl status andaru-upnp` and the journal rate.

### C5. Clear, stop and disable do not end flows that already use a mapping
- Reach: `default`. Confidence: `likely`.
- Where: `internal/generation/upnp.go:224-233` (`ClearUPnP`), `:30-31` (stop), unit `ExecStopPost=nft destroy table`,
  `internal/render/upnp.go:81` (forward accept applies to the first packet; later packets ride conntrack). No
  conntrack flush exists for this path (`conntrack` appears only in `internal/render/nft.go`, `internal/host/usage*`
  and a traffic test).
- What is wrong: "released" should mean given back when the operator says so. Destroying `table inet miniupnpd`
  removes the DNAT rules, but the conntrack entries those rules created keep their translation, and established
  connections stay accepted.
- Scenario: operator sees an unwanted mapping in use and presses "Clear all mappings", or turns the service off and
  applies.
- Consequence: the UI and the audit log say every mapping was dropped, while the existing inbound TCP connection or
  UDP flow continues until it ends or times out (established TCP: days by default). A UDP flow that keeps sending
  never times out.
- Settles it: in `TestUPnPInNamespace`, open a TCP connection through a mapping, clear, send more data.

### C6. A status read that outlives the engine's 40 s wait leaves its file in the state directory for good
- Reach: `supported` (large tables, slow nft, loaded host). Confidence: `likely`.
- Where: `internal/engine/upnp_api.go:19` (`upnpWait = 40s`), `:92-101`, `internal/engine/runner_linux.go:16,69-85`
  (`systemd-run --wait`, `RuntimeMaxSec=180`), `cmd/andaru/wgstatus.go:34-36,52-87` (30 s per command, then
  `os.Rename(tmp, outPath)`).
- What is wrong: three bounds disagree. The engine waits 40 s. The verb runs three commands with 30 s each, so up
  to 90 s plus parsing. The transient unit may live 180 s. When the engine's context ends, it kills `systemd-run`,
  which does not stop the unit, and `defer os.Remove(path)` deletes the placeholder. The verb then finishes and
  `writeStatusFile` accepts a missing `outPath` (`os.IsNotExist` is tolerated) and renames its temp file into place.
  Nobody owns that file any more, and no start-up sweep removes `upnp-status-*.json` (none found in `internal/` or
  `cmd/`).
- Scenario: status requested while the chain is large (C2) or nft is slow; each poll that times out adds one file.
  The UI polls every 15 s per visible tab.
- Consequence: orphan files, each as large as the mapping list (not capped on the write side), pile up in the
  engine's state directory until the disk that holds configuration and audit data fills. Late realize units also
  stack: every timed-out poll leaves a root process running for up to 180 s. The same holds when the engine crashes
  mid-request. The sibling status verbs share the helper; this PR adds the instance whose output size is driven by
  LAN clients.
- Settles it: make `nft` sleep 45 s in a fake `run` and look at the state directory.

### C7. Clear is audited as failed when the restart outlives the wait, and may then run twice
- Reach: `supported`. Confidence: `suspicion`.
- Where: `internal/engine/upnp_api.go:59-84`, `internal/generation/upnp.go:229` (blocking `systemctl restart`,
  30 s limit in `runBounded`).
- What is wrong: `clearMappings` first spends up to 40 s on a status read, then up to 40 s on the clear, so the
  request may take 80 s while the unit behind it may run 180 s. The restart is blocking: stop (miniupnpd removing
  its rules, default `TimeoutStopSec` 90 s), `ExecStopPost`, `ExecStartPre`, then the fork. When the engine's
  context ends first, the handler records `ResultFailure` and answers 502, but the job it queued in systemd still
  completes.
- Consequence: the audit log says the clear failed although every mapping was dropped; the operator retries and
  restarts miniupnpd again. Concurrent clears are not serialised either (the verb takes no lock by design).
- Settles it: time `systemctl restart andaru-upnp` with tens of thousands of mappings.

### C8. Stop inside an apply is blocking but limited to 10 s
- Reach: `supported`. Confidence: `suspicion`.
- Where: `internal/generation/upnp.go:30-45` (stop has no `--no-block`), `cmd/andaru/realize.go:59-70` (10 s limit
  for every `Run` except add-on units).
- What is wrong: the comment at `realize.go:60` gives add-on units 25 s because a stop may take longer than 10 s;
  `andaru-upnp.service` gets no such allowance and has the default 90 s stop timeout. miniupnpd deletes its rules
  one by one on SIGTERM.
- Scenario: UPnP is disabled and applied while the table is large.
- Consequence: `settle` returns `stop miniupnpd: ... killed`, so an apply that only switches UPnP off fails and may
  roll back, while systemd still completes the stop; the rollback then restarts miniupnpd with an empty table.
  Mappings are lost and the setting is not applied.
- Settles it: measure miniupnpd's shutdown time against the mapping count.

### C9. One status request costs a transient root unit, four processes and two full chain listings, with no sharing
- Reach: `supported`. Confidence: `suspicion`.
- Where: `internal/engine/upnp_api.go:20-27,87-111`, `internal/generation/upnp.go:76-93`,
  `web/src/screens/UpnpScreen.tsx:24,40-47` (15 s poll, plus a full `leases()` read on every tick).
- What is wrong: no cache, single-flight or concurrency limit. Cost is per viewer and per tab, and each unit of cost
  grows with the mapping count, which LAN clients control. The clear handler adds one more full read before it acts
  (review round 1 finding 10 changed the failure handling, not the cost).
- Consequence: any `status.read` account, or a few open tabs, multiplies root-side work that an unprivileged LAN
  host can make arbitrarily heavy; together with C6 the reads overlap instead of queueing.

### C10. Counters lose precision in the browser
- Reach: `latent`. Confidence: `suspicion`.
- Where: `internal/generation/upnp.go:70-71` (`uint64` packets and bytes), `web/src/types.ts` (number).
- What is wrong: values above 2^53 (about 9 PB) are not exact in JavaScript. Far from any real mapping; listed
  because the lens asks for every narrowing.

### C11. Audit layout v4 rebuilds the whole events table at the first start after the upgrade
- Reach: `default` (once per host). Confidence: `suspicion`.
- Where: `internal/audit/store_linux.go:524`, `internal/audit/sqlite.go:188-195`, `internal/audit/model.go:21-24`.
- What is wrong: adding one action name to a CHECK constraint copies up to 100,000 events (80,000 general plus
  20,000 protected), so the engine needs about twice the audit database's size free and a longer first start. The
  cost is not stated anywhere, and the test migrates a database with 2 events only.
- Consequence: on a nearly full state partition the engine may not start after the update. What happens on a
  failed migration was not traced.

### C12. `outside lens`: a description that looks like an escape is rewritten
- Reach: `hostile`/`latent`. Confidence: `suspicion`.
- Where: `internal/generation/upnp.go:204-222`, `:194-195`.
- What is wrong: `unescapeUserdata` turns any literal `\xNN` in the text into a byte, and
  `TrimSuffix(text, " }")` cuts a description that itself ends in ` }`. Whether libnftnl escapes a literal
  backslash was not checked.
- Consequence: the "by whom" column can show text the client did not send.

## 2. Inventory

Obligations: O1 quantitative statements hold, O2 bound limits real cost, O3 behaviour at the limit, O4 release on
every exit, O5 no unbounded growth, O6 values survive representation, O7 totals account for multiplicity.

| # | Resource or statement | Owner, bound, end | Verdict |
| --- | --- | --- | --- |
| 1 | miniupnpd process (`andaru-upnp.service`) | Owner systemd; one instance; ends on stop or missing conf | O3/O5 fail: endless 5 s loop (C4). O4 holds for the pid file: systemd removes `PIDFile=` after stop (memory). O7 holds: one unit. |
| 2 | `table inet miniupnpd` | Owner the unit; created by `ExecStartPre`, destroyed by `ExecStopPost` | O4 holds for rules on every stop path, including a crash, since `ExecStopPost` runs after failure too. Fails for conntrack state (C5). |
| 3 | Mappings (rules in `prerouting_upnp`) | Owner miniupnpd; bound only by port space, 129,024; end: restart | O2/O3/O5 fail (C2, C3). |
| 4 | Status temp file `upnp-status-*.json` | Owner engine; `defer os.Remove` | O4 holds on normal paths; fails after a timeout or engine crash (C6). |
| 5 | Realizer temp `.status-*` | Owner verb; `defer os.Remove`, rename | O4 holds, except a kill between create and rename leaves it (existing helper, not traced further). |
| 6 | Status read cap `4<<20` | Bytes of JSON | O2/O3 fail: unit differs from mappings, silent truncation (C2). |
| 7 | `runBounded` output and 30 s limit | Per command | O2 fails: no size cap. O7 fails: three commands, 90 s against a 40 s wait (C6). |
| 8 | `upnpWait` 40 s | Per call | O7 fails: clear makes two calls, 80 s (C7). |
| 9 | Transient unit `andaru-realize-upnp-status-<ns>` | `RuntimeMaxSec=180`, `--collect` | O4: unit outlives the caller (C6). Unique names, so O5 holds after collection. |
| 10 | `systemctl stop` inside apply | 10 s `Run` limit | O3 suspicion (C8). |
| 11 | `systemctl restart --no-block`, boot `start --no-block` | Queued jobs | Holds: systemd merges or replaces queued jobs, nothing accumulates. |
| 12 | `downloadKbps`/`uploadKbps` 1..100,000,000 | Schema | O1/O6 fail above about 4,294,967 (C1). Go `int` multiplication holds: 1e11 fits in 64 bits. |
| 13 | `acl` maxItems 64, `listenSegments` maxItems 16 | Schema | Holds: 16 `listening_ip` lines and 64 permission lines are small. Whether miniupnpd caps listen addresses was not checked. |
| 14 | String lengths: `externalAddress` 15, `address` 18, `ports` 11, description 256, STUN host 253 | Schema | Hold: `255.255.255.255` is 15, `255.255.255.255/32` is 18, `65535-65535` is 11. miniupnpd's config line buffer against a 258-byte comment line was not checked. |
| 15 | Deny lines from `upnpTaken` | Bounded by rules, forwards, aliases, VPN objects | Holds for size: sorted and compacted. Overlapping spans are not merged, which is harmless. |
| 16 | `portsOf` recursion, depth > 8 | Config | Holds if port groups cannot nest, as `nft.go:668-682` assumes (one level). With nesting the walk would be exponential and silent past depth 8; validation of nesting was not traced. |
| 17 | `validateUPnP` error cap 100 | Per call | Holds: 16 + 64×3 + fixed rows may exceed 100, and the cap drops the rest, as elsewhere. |
| 18 | `upnp_changes` table, one row per save | Config store | Same growth as every other singleton; retention is the store's, not traced. |
| 19 | Audit event per clear | General budget 80,000 | Holds: pruned by the existing budget. Migration cost: C11. |
| 20 | UI poll 15 s, `useVisiblePoll` | Component | O4 holds: interval and listener are removed on unmount; hidden tabs do not poll. Cost per tick: C9. |
| 21 | UI `readSeq`, `mounted` refs | Component | Hold: plain counters and flags. |
| 22 | Counters `uint64` to JSON number | Wire | O6: C10. |
| 23 | `unescapeUserdata`, `upnpDescriptions` buffers | Per read | Bounded only by nft's output (row 7). |
| 24 | Design text "mappings survive any apply that leaves `miniupnpd.conf` unchanged" | Doc | Holds in code: digest compare at `generation/upnp.go:32`. The `!r.active` branch restarts a unit that is between retries, which drops nothing. |
| 25 | Design text "clients renew" | Doc | Misleading for expiry (C3). |
| 26 | `TestUPnPInNamespace` in the CI root suite | CI | Unexamined for cleanup and timeouts. |
| 27 | Web tests, `upnpEdit.ts` limits against the schema | UI | Unexamined beyond the kbps fields. |
| 28 | `/run/andaru-upnp` tmpfiles entry, mode 0755 | tmpfs | Holds: two small files. |

## 3. Outside my lens

- `ReadUPnPStatus` reads any `is-active` failure as "stopped", so a systemd hiccup hides the clear button (already
  rejected in the PR as round 1 finding 5).
- A TCP-only static forward denies the same port to UDP mappings (documented over-deny).

## Not checked

- miniupnpd 2.3.10 source for C1, C3, C8 and row 13/14 (memory only).
- `useResource` behaviour on error (decides whether the clear button disappears in C2).
- Failure path of the audit migration, and the sibling status verbs' history of orphan files.
- Rows 26 and 27; `openapi.json`; man pages.
- Nothing was run.
