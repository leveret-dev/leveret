# andaru#267 — lens: failure paths (discovery)

Nothing was executed; all findings come from reading `git diff base pr` and the surrounding code. Behaviour of
miniupnpd 2.3.10, systemd and nft is from memory, not from a run: each candidate that depends on it says so.

## 1. Candidates

| # | Impact | Reach | Sure | Where | What is wrong |
|---|--------|-------|------|-------|---------------|
| C1 | Medium | supported | likely | `internal/generation/upnp.go:32`, `internal/render/upnp.go:112-115` | miniupnpd is not restarted when a listen segment's address changes |
| C2 | Medium | default | likely | `internal/generation/upnp.go:229`, `internal/engine/upnp_api.go:76-83` | Clear reports failure (502 + audit `failure`) after the mappings were already dropped |
| C3 | Medium | default | likely | `internal/engine/upnp_api.go:74-78`, `internal/engine/runner_linux.go:39` | Clear cut off by the 40 s limit or a client disconnect is audited as failed while the restart still completes |
| C4 | Medium | latent | suspicion | `internal/generation/upnp.go:28-29`, `internal/generation/ownership.go:206-213` | No "if present" cleanup: miniupnpd and its table outlive a state in which no set names its file |
| C5 | Medium | latent | suspicion | `internal/generation/upnp.go:169-171` | A rule the parser cannot read is silently dropped, so status shows fewer (or no) mappings than exist |
| C6 | Low | supported | sure | `web/src/screens/UpnpScreen.tsx:432`, `internal/generation/upnp.go:78-80`, `internal/engine/upnp_api.go:60` | A crash-looping or failed-to-start miniupnpd is reported as "not running, apply an enabled service first" |
| C7 | Low | supported | sure | `packaging/systemd/andaru-upnp.service:10,19-20` | Persistent start failure retries every 5 s for ever, with no limit and no surfaced state |
| C8 | Low | supported | likely | `internal/generation/upnp.go:23-46`, `internal/generation/realize.go:459-464` | A failed activation that never reached the UPnP step still restarts miniupnpd on restore, dropping mappings |
| C9 | Low | supported | suspicion | `internal/generation/upnp.go:38-44`, `cmd/andaru/realize.go:62-70` | Blocking `systemctl stop` under the realizer's 10 s limit can fail an apply that disables UPnP |
| C10 | Low | latent | sure | `internal/generation/upnp.go:189` | `strings.Fields(rest + " ")[0]` panics on a header line with nothing after the chain name |
| C11 | Low | supported | likely | `internal/generation/upnp.go:78-92`, `internal/render/upnp.go:140-143` | "Running" hides a miniupnpd that turned port mapping off itself (private or unknown external address, STUN failure) |
| C12 | Low | supported | suspicion | `internal/generation/upnp.go:78-85` | Status read racing a restart answers 503 instead of a state |
| C13 | Low | supported | sure | `internal/render/upnp.go:54-60` | A listen segment whose link is unusable is dropped from the rendered service without a finding |
| C14 | Low | latent | suspicion | `packaging/systemd/andaru-upnp.service:18` | A failing `ExecStopPost` leaves miniupnpd's DNAT rules loaded while status reads "stopped, no mappings" |
| C15 | Nit | supported | suspicion | `internal/generation/upnp.go:204-215` | A literal `\xNN` typed in a description is decoded as a byte |

### C1 — stale listen address (Medium, supported, likely)

- Scenario: UPnP enabled on LAN `192.168.40.1/24`, ACL `allow … 192.168.0.0/16` (or `0.0.0.0/0`). The operator
  changes the segment's address (`.1` to `.254`, or to another subnet inside the ACL) and applies.
- `miniupnpd.conf` carries only `listening_ip=<interface name>` (`render/upnp.go:112-115`), so its digest is
  unchanged. `upnp()` restarts only on a digest change or an inactive unit (`generation/upnp.go:32`), so miniupnpd
  keeps running.
- miniupnpd resolves an interface name to address and mask once, at start. It keeps advertising the old address in
  SSDP `LOCATION` and treats senders outside the old subnet as not on the LAN.
- Outcome: discovery and mapping requests fail on that segment while status says "Running". Nothing reports it;
  only a clear or an unrelated config change fixes it.
- Same class: an apply that recreates the listen device (bridge, VLAN, bond change) with an unchanged file; the
  multicast membership is on the old device.
- The render lists `/segments` as a source of the file, yet no address reaches its content.
- Settle: in a container, start miniupnpd on `listening_ip=<ifname>`, change the address, send an M-SEARCH.

### C2 — clear fails after the effect (Medium, default, likely)

- `ClearUPnP` runs a blocking `systemctl restart andaru-upnp.service` (`generation/upnp.go:229`). The stop half
  (miniupnpd's own teardown, then `ExecStopPost=nft destroy table`) drops every mapping before the start half runs.
- If the start half fails (`ExecStartPre` nft error, or miniupnpd exiting because a listen interface has no address,
  which the PR says happens), `systemctl restart` exits non-zero.
- Outcome: 502 `UPNP_CONTROL_FAILED` "miniupnpd could not be restarted", audit row `upnp.mappings_cleared` =
  `failure`, UI shows a red alert. Yet every mapping is gone, which is what the audited action is.
- The unit test only covers `clear` returning an error with no effect (`engine/upnp_api_test.go:41-43`).

### C3 — clear abandoned part-way (Medium, default, likely)

- `clearMappings` bounds the verb with `upnpWait` (40 s) derived from `r.Context()` (`engine/upnp_api.go:74`).
- The runner is `exec.CommandContext(ctx, "systemd-run", "--wait", …)` (`engine/runner_linux.go:39`). Cancelling
  the context kills the waiting client, not the transient unit; the unit runs on under `RuntimeMaxSec=180`.
- Scenario: the browser tab closes, a proxy times out, or the restart takes longer than 40 s (`runBounded` itself
  allows 30 s). The handler records `failure` and answers 502; the restart completes and clears the mappings.
- Before the limit, `runtime()` may already have used up to 40 s of the same request on the status pre-check.
- Settle: a fake runner that ignores cancellation, or cancel the request while `systemctl restart` sleeps.

### C4 — no cleanup when no set names the file (Medium, latent, suspicion)

- `upnp()` returns at once when neither set holds `miniupnpd.conf` (`generation/upnp.go:28-29`).
- The siblings do not: `ipsec()` calls `cleanupIPsecOnTeardownIfPresent` in that case (`generation/ipsec.go:249`),
  and `Teardown` with `p.Live == nil` runs the IPsec, OpenVPN and add-on "if present" cleanups
  (`generation/ownership.go:206-213`). UPnP has none.
- Scenario: a rollback ends in "nothing to restore" (pointers cleared, `/run` files left), or a kill leaves files
  ahead of the pointers; then a factory reset or the next activation runs with a `from` set that lacks the file.
- Outcome: miniupnpd keeps running with `table inet miniupnpd` (hooked at `dstnat + 1`) and the stale file. Its DNAT
  rules still translate WAN connections to the firewall's own address on mapped ports. A factory reset leaves it too.
- Settle: check whether those sibling cleanups were added for a reachable state; drive `Teardown` with
  `Live == nil` and the unit active.

### C5 — unparsed rule is silently absent (Medium, latent, suspicion)

- `ParseUPnPMappings` skips any rule lacking a protocol, port or address (`generation/upnp.go:169-171`), and any
  expression whose right side is not an integer (`:154-156`).
- If nft's JSON prints miniupnpd's protocol match in another shape (for example `ip protocol` with `"right": "tcp"`),
  every rule is skipped. Status then says "Running, no client holds a mapping" while mappings exist.
- No count of skipped rules, no log, no error. The namespace test adds rules by hand with `nft add rule`, so no test
  reads rules a real miniupnpd wrote.
- Settle: `nft -j list chain inet miniupnpd prerouting_upnp` after a real miniupnpd 2.3.10 mapping, fed to the parser.

### C6 — wrong cause for an inactive unit (Low, supported, sure)

- Any `is-active` failure (unit `activating`, `auto-restart`, `failed`, or systemctl itself failing or timing out)
  becomes `ServiceActive: false, nil` (`generation/upnp.go:78-80`).
- UI text: "miniupnpd is not running. It starts once an enabled UPnP service is applied." The clear API answers 409
  "apply an enabled UPnP service first". Both are false when the service is enabled, applied and failing to start.
- The PR body rejects two neighbouring findings (round 1 #5, round 2 #5); the point here is that the message states
  a cause that is not the cause, in the one case the operator must act on.

### C7 — unbounded restart loop (Low, supported, sure)

- `Restart=always`, `RestartSec=5s`, `StartLimitIntervalSec=0`. A cause that never clears (listen segment with a
  down link, a config miniupnpd rejects, a failing `ExecStartPre`) restarts for ever.
- Each attempt runs `nft -f` and `nft destroy table` and writes journal lines: roughly 17,000 attempts a day.
- The apply already succeeded (`--no-block`), so nothing else ever reports it. See C6 for what the UI says.

### C8 — needless mapping loss on a failed activation (Low, supported, likely)

- `settle` runs `sessions`, `openvpn`, `services`, `ipsec`, then `upnp` (`generation/realize.go:450-464`).
- Scenario: generation B changes `miniupnpd.conf` (or removes it) and fails at an earlier step. miniupnpd was never
  touched. The restore calls `settle(next, restored)`: the digests differ (or `!had`), so it restarts miniupnpd.
- Outcome: every mapping dropped by an apply that was rolled back, against "mappings survive any apply that leaves
  `miniupnpd.conf` unchanged" as seen by the operator, since the running file ends unchanged.

### C9 — stop under a 10 s limit (Low, supported, suspicion)

- `stop` is the one blocking call (`generation/upnp.go:38-44`). The realizer gives non-add-on systemctl 10 s
  (`cmd/andaru/realize.go:62-70`).
- miniupnpd removes each mapping and sends SSDP byebye on SIGTERM, then `ExecStopPost` runs. Over 10 s, the apply
  that disables UPnP fails with "stop miniupnpd" and is rolled back, and the restore queues a restart.
- Settle: time `systemctl stop` with a few hundred mappings.

### C10 — panic in the description reader (Low, latent, sure)

- `strings.Fields(rest + " ")[0]` (`generation/upnp.go:189`): when `rest` is empty, `Fields(" ")` is empty and the
  index panics. The `+ " "` does not guard it.
- Needs a line that is exactly `inet miniupnpd prerouting_upnp ` in nft's debug output. Outcome: the status verb
  dies with a stack trace and the API answers 503.

### C11 — "Running" while mapping is off (Low, supported, likely)

- With a DHCP uplink that receives a private or CGNAT address, or a STUN server that does not answer, miniupnpd
  stays up and refuses mappings. Validation cannot see a dynamic address (`config/upnp.go:80-84`).
- Status has only `serviceActive`; the screen shows "Running" and "No client holds a mapping".

### C12 — status during a restart (Low, supported, suspicion)

- `is-active` succeeds, then the unit restarts (apply or clear, both lockless against status) and the table is
  destroyed; `nft list chain` fails and the API answers 503 "inspect the engine journal" for a normal transition.
- The two listings are also not one snapshot; a rule added between them only loses its description.

### C13 — silent partial listen set (Low, supported, sure)

- `upnpInterfaces` keeps only listen segments whose link is usable (`render/upnp.go:54-60`). The
  `DEPENDENCY_UNAVAILABLE` warning fires only when none is left. One unusable segment out of two is dropped silently.

### C14 — `ExecStopPost` failure (Low, latent, suspicion)

- If `nft destroy table inet miniupnpd` fails on a stop, `systemctl stop` still succeeds. Rules miniupnpd did not
  remove itself stay hooked. Status does not read nft for an inactive unit, so it reports no mappings.

### C15 — description escapes (Nit)

- libnftnl prints a backslash as itself, so a client description containing the text `\x41` is shown as `A`.

## 2. Inventory

Obligations: O1 followed to end, O2 prior effects, O3 truthful to caller, O4 real cause, O5 bounded, O6 fallbacks,
O7 unexpected failures, O8 absent or malformed data.

| Row | Operation | Verdict |
|-----|-----------|---------|
| I1 | `upnp()`: `restart --no-block` | O1 ok: error returned, apply fails and restores. O3: success means "queued", by design; who learns of a later failure: C6, C7. O2: C8. |
| I2 | `upnp()`: `stop` (blocking) | O1 ok. O5: C9. O2: file already removed by `place`; restore rewrites it and restarts. |
| I3 | `upnp()`: `r.active` | Any error reads as inactive, so the worst case is an extra restart (mappings lost on a transient systemctl failure). Low, folded into C8's class. |
| I4 | `upnp()`: neither set has the file | C4. |
| I5 | `upnp()`: digest compare | `placedDigest == ""` forces a restart: safe side. Digest does not cover addresses: C1. |
| I6 | `settle` order, earlier step fails | C8. Rollback retry by the timer covers a skipped UPnP step. |
| I7 | `bootUPnP` | Error logged, boot continues: ok, matches `bootIPsec`. `start` is right on a fresh boot. Not checked: `boot` verb re-run on a live system. |
| I8 | `Teardown` | Live set: `settle` stops the unit, ok. `Live == nil`: C4. |
| I9 | Unit: `ExecStartPre` nft | Failure loops under `Restart=always`: C7. Script is atomic (create, delete, create). |
| I10 | Unit: `ExecStart`, forking with PID file | Exit before the PID file fails the start and retries: ok in outcome, C7 for bound. |
| I11 | Unit: `ExecStopPost` | C14. |
| I12 | Unit: `ConditionPathExists` | A missing file skips the start without failure and without restart: ok. |
| I13 | `ReadUPnPStatus`: `is-active` | C6. |
| I14 | `ReadUPnPStatus`: two nft listings | Errors returned with distinct messages: ok. Race: C12. |
| I15 | `ParseUPnPMappings`: outer JSON | Malformed JSON is an error: ok. |
| I16 | `ParseUPnPMappings`: per rule | C5 (O8). |
| I17 | `upnpDescriptions` / `unescapeUserdata` | C10, C15. Invalid UTF-8 and control characters replaced: ok. |
| I18 | `ClearUPnP` | C2. "not running" is returned as a plain error and becomes 502 (rejected in the PR body, round 2 #8). |
| I19 | `writeUPnPStatus` / `writeStatusFile` | Read error writes nothing and exits 1; temp file plus rename: ok. |
| I20 | `upnpAPI.runtime` | Temp file removed on every path; verb error, unreadable or malformed file all return an error: ok. |
| I21 | `clearMappings`: pre-check | Status error falls through to the verb, which re-checks: ok and tested. |
| I22 | `clearMappings`: audit begin | Refused before any effect: ok. |
| I23 | `clearMappings`: verb | C2, C3. `finish` uses its own background context: ok. |
| I24 | `realize` verbs during a factory reset | Exit 1, API answers 503 or 502: truthful enough. |
| I25 | Audit layout v4 migration | Range check `>= 1 && < LayoutVersion` routes v3 through the rebuild; failure closes the store. An older image refuses v4 (rejected in the PR body). Not examined further. |
| I26 | Config store: `upnp_changes` DDL | `CREATE TABLE IF NOT EXISTS` in `additiveDDL`: an existing database gains it. Ok on reading; not run. |
| I27 | `prepareChangesWithCatalog`: unmarshal | Error becomes `VALIDATION_FAILED`: ok. |
| I28 | `validateUPnP` | Disabled service keeps reference and syntax checks only: ok. Dynamic uplink address unknowable: C11. |
| I29 | `render.upnp`: tool missing | `TOOL_MISSING` error finding: ok. |
| I30 | `render.upnp`: interfaces unavailable | Warning when nothing renders: ok. Partial: C13. |
| I31 | `render.upnpTaken` | `spanOf` ignores parse errors, but port-forward ports and literals are validated upstream. Unknown alias reference is skipped silently (not denied): Low, unexamined beyond that. |
| I32 | UI: save | Server errors mapped to fields or a failure banner; `reload` does not throw: ok. |
| I33 | UI: clear | Shows the server's message: inherits C2, C3. |
| I34 | UI: status poll | Lease failure falls back to no host names by design. Stopped text: C6. |
| I35 | Namespace test | Unexamined for this lens beyond noting it uses hand-written rules (see C5). |

## 3. Outside my lens

- Parser shape versus real miniupnpd output is never tested with a real daemon (test honesty).
- Each status poll starts a transient systemd unit and two nft processes (cost).
- React key `${protocol}/${externalPort}` can repeat if miniupnpd holds two rules for one port (UI).
- Status-read is lockless against applies by design; ordering of `dstnat + 1` against add-on DNAT is listed as
  unchecked in the PR body (interaction).

## 4. Not checked

- Nothing was run: no Go tests, no miniupnpd, no nft, no systemd.
- miniupnpd behaviours assumed from memory: address resolved once at start (C1), teardown time on SIGTERM (C9),
  staying up with mapping disabled (C11), exact nft JSON for its rules (C5).
- Whether cancelling `systemd-run --wait` leaves the transient unit running (C3) was reasoned, not tested.
- `web/src/upnpEdit.ts`, `web/src/api.ts`, the OpenAPI text beyond response codes, man pages and the design document
  were not read for this lens.
- Audit migration internals (`migrateAuditV2`) and the `boot` verb re-run on a live system.
