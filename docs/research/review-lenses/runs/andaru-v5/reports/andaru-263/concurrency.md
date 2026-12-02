# andaru#263, lens `concurrency`: discovery report

Pre-walk subagent ran and its list was used (22 entries). Nothing was executed; all verdicts come from reading
`git diff base pr` and the surrounding code. Statements about systemd behaviour rest on memory (no lookup done).

## 1. Candidates

### C1. A retried rollback (or restore) no longer recreates the changed WireGuard device

- Reach: `supported` (needs a failure or kill between two steps of a rollback). Confidence: `likely`.
- Where: `internal/generation/realize.go:327-389` (`changedWireGuard`), `:391-401` (`settle`), `:935-944`
  (`Rollback` `restore` closure), `:774-781` (`Activate` restore path).
- What is wrong: `changedWireGuard` decides which devices to delete by comparing the files **on disk** with the
  target set. `place` then rewrites the disk to the target set. The decision is therefore consumed by `place`: it
  exists only in the memory of that one process. The delete itself happens later, in `settle`.
- Scenario: generation N+1 revokes a peer or rotates a key on `wg0`; it is unconfirmed and rolled back by the
  timer unit (`Restart=on-failure`, `RestartSec=10`, by design "the timer retries").
  1. Attempt 1: `changedWireGuard(from, target)` returns `[wg0]`; `place` succeeds, so disk now equals target.
  2. `networkctl delete wg0` fails (10 s tool timeout, networkd busy or restarting; only `slog.Warn`), then
     `networkctl reload` fails and `settle` returns the error. Or the process is killed between `place` and the
     delete (`RuntimeMaxSec=180`, unit stop, OOM).
  3. Attempt 2: `changedWireGuard` reads the disk, finds it equal to target, returns nothing. `networkctl reload`
     succeeds. The rollback is recorded as done.
- Consequence: the kernel device keeps the peers and keys of the generation that was rolled back, while files,
  pointers and the UI say the previous generation is live. A peer the rollback should have restored stays
  missing, or a peer and key from the unconfirmed generation stay authorised. Nothing corrects it until the next
  change to that interface or a reboot. The same mechanism applies to the restore path inside `Activate` when it
  is re-entered through the rollback timer.
- Reasoning: the code comment at `:933-934` states that the generation stays pending and the timer retries until a
  reload succeeds; the WireGuard recreation is the only part of `restore` that is not idempotent across retries.
- Would settle it: a test that fails `networkctl reload` once after a WireGuard change, then runs `Rollback`
  again and counts `networkctl delete wg0`.

### C2. A failed `networkctl delete` is only logged; the apply then reports success with stale peers and keys

- Reach: `supported`. Confidence: `likely`.
- Where: `internal/generation/realize.go:393-398`.
- What is wrong: the delete is the whole mechanism for applying a peer revocation or key rotation (the PR body
  says reload alone does not apply them). Its failure is a warning, `networkctl reload` then succeeds, and
  `swapAndVerify` verifies only link state (`o.unmet`), not peers or keys.
- Scenario: an operator removes a compromised peer and applies; `networkctl delete wg0` fails or times out (10 s
  limit in `cmd/andaru/realize.go:62`); reload succeeds; the generation verifies and is confirmed.
- Consequence: the revoked peer still connects, or the old private key or PSK stays in use, while the apply
  shows success. On the next apply `changedWireGuard` sees disk equal to target and does not try again.
- Would settle it: confirm that `o.unmet` has no WireGuard peer check; inject a delete failure in the fake runner.

### C3. Race between `networkctl delete` and `networkctl reload` inside networkd

- Reach: `default` for any edit of a live interface. Confidence: `suspicion` (rests on memory of networkd).
- Where: `internal/generation/realize.go:393-401`.
- What is wrong: `networkctl delete` returns once the kernel accepted the removal; networkd learns of it later,
  from a netlink notification. The reload request arrives on a different channel. If networkd handles the reload
  before the removal notification, it may still consider the netdev present, skip creating it, and then drop it
  when the notification arrives.
- Consequence: `wg0` stays absent after an apply. Whether activation then fails depends on whether `o.unmet`
  expects `wg0`; `names` is computed from the links connected **before** the change, so a tunnel without carrier
  expectations may not be checked at all, and the apply could succeed with the VPN down.
- Related, certain part: every edit of an interface (even adding one peer) deletes the device, so all peers on it
  lose their sessions and counters for the length of delete, reload and reconfiguration.
- Would settle it: the networkd source for the image's systemd version (reload handling of an existing netdev
  whose link is being removed), and a lab run that edits a peer in a loop and checks `ip link show wg0`.

### C4. An abandoned status request leaves a root-owned `wg-status-*.json` in the state directory for ever

- Reach: `default` (browser tab closed or request timed out at the wrong moment). Confidence: `likely`.
- Where: `internal/engine/wireguard_api.go:378-394`, `cmd/andaru/wgstatus.go:51-78`,
  `internal/engine/runner_linux.go:83-84`.
- What is wrong: the engine creates the file, runs `systemd-run --wait`, and removes the file in a `defer`. When
  the request context ends (client gone, or the 20 s `wireguardStatusWait`), only the `systemd-run` client is
  killed; the transient unit keeps running (up to `RuntimeMaxSec=180`). The helper's `Lstat` accepts a missing
  file, and its `os.Rename` then creates the output file again after the engine removed it.
- Consequence: one orphan file per abandoned request, never cleaned, in the engine's state directory. They
  accumulate in whatever reads or copies that directory (backup, disk usage). The helper's `.wg-status-*`
  temporary file leaks the same way if the helper is killed before its own `defer`.
- Would settle it: confirm that killing `systemd-run --wait` does not stop the unit; check whether anything
  sweeps `wg-status-*` at engine start (I found no such code).

### C5. Every status poll starts its own privileged transient unit; there is no single flight and no cache

- Reach: `default`. Confidence: `sure` on the mechanism, `suspicion` on how much it costs.
- Where: `internal/engine/wireguard_api.go:373-394`, `web/src/screens/WireGuardScreen.tsx:60,192`
  (`STATUS_POLL_MS = 15_000`), `web/src/useResource.ts:105-117` (no in-flight guard).
- What is wrong: each `GET /api/v1/status/vpn/wireguard` runs `systemd-run --wait --collect` with a unique unit
  name. Requests are not shared or serialised. The server may wait 20 s while the UI polls every 15 s, so one
  slow answer overlaps the next poll, per open tab and per user.
- Consequence: PID 1 creates and collects a unit and writes journal lines for every poll of every open screen;
  the journal fills with unit start and stop messages and pushes out other entries. When `wg` is slow (for
  example while an apply holds the kernel's network lock), requests and units pile up instead of sharing one.
- Would settle it: `journalctl` on a host with the screen open; a count of units under concurrent requests.

### C6. Status read outside the generations lock reports a half-applied state as "not applied"

- Reach: `default` (screen open during an apply). Confidence: `likely`.
- Where: `cmd/andaru/realize.go:169-171`, `internal/engine/wireguard_api.go:326-369`.
- What is wrong: `wg-status` deliberately runs while `Activate` or `Rollback` holds the lock. Between
  `networkctl delete` and the end of the reload the device is absent or has no peers. `statusView` also reads
  the saved configuration first and the kernel up to 20 s later, and joins the kernel against the **saved**
  configuration, not the applied generation.
- Consequence: during an apply the screen shows the interface inactive and every peer `applied: false` and
  offline; with a saved but unapplied edit, peers are reported as applied or not applied against a
  configuration that is not running. A saved peer whose key was changed appears twice (old key unnamed and
  applied, new key named and not applied).

### C7. Peer export reads the configuration twice; a save in between mixes two versions

- Reach: `latent` (needs a save during an export). Confidence: `sure` on the mechanism.
- Where: `internal/engine/wireguard_api.go:221-275`, `internal/config/wireguard.go:478-515`.
- What is wrong: `WireGuardInterfaces` and `WireGuardPresharedKey` are two separate `s.read` snapshots, with a
  durable audit write between them.
- Scenario: another administrator rotates the interface key or the peer's PSK between the two reads.
- Consequence: the exported `.conf` carries the interface public key, addresses and port of version N with the
  PSK of version N+1, and the audit says the export succeeded. The client configuration does not connect, with
  no error anywhere. If the peer is deleted in between, the audit records a failure and the response is 404,
  which is consistent.

### C8. Tests of the recreation do not cover failure or retry (obligation 7)

- Reach: `latent`. Confidence: `sure`.
- Where: `internal/generation/wireguard_test.go:69-121,185`.
- What is wrong: the tests assert the order "delete before reload" and the delete count on a fake runner that
  always succeeds, in one pass. No test fails the delete or the reload, and none runs `Rollback` twice. No test
  runs `wg-status` during an apply or abandons a status request.
- Consequence: C1, C2 and C4 are invisible to the suite.

## 2. Inventory and verdicts

Actors: (a) `andaru realize activate|rollback|confirm|boot` and the other locked verbs; (b) the rollback timer
unit, which retries; (c) `andaru realize wg-status`, unlocked, one per status request; (d) the engine (root)
serving HTTP: status, export, key pair, configuration saves; (e) systemd-networkd, reading
`/run/systemd/network` and reacting to netlink; (f) the kernel WireGuard device and remote peers; (g) PID 1
(transient units, `RuntimeMaxSec`); (h) the browser (15 s poll, several tabs and users); (i) a factory reset.

| Row (shared thing: readers / writers) | 1 observe-act | 2 across suspension | 3 protection | 4 bystanders | 5 progress | 6 lifecycle | 7 tests |
| --- | --- | --- | --- | --- | --- | --- | --- |
| On-disk `.netdev`/`.key`/`.psk`: read by `changedWireGuard`, networkd; written by `place` | Fails: C1 (decision lost after `place`) | Fails: C1 across process restart | Holds: `Realizer.lock` (flock, freed when the holder dies) covers every writer | Holds: keys are written before the `.netdev` (render order `.key`, `.psk`, `.netdev`), each by atomic rename, owner set before rename | Holds: tools limited to 10 s | Fails: C1 (rollback against its own retry) | Fails: C8 |
| Kernel `wg*` device: written by networkd and `networkctl delete`; read by `wg-status`, peers | Fails: C2, C3 | Suspicion: C3 | Not covered: `wg-status` is unlocked by design; result C6 | C3: all peers dropped on any edit | Holds | C6 | Fails: C8 |
| `wg-status-*.json` in state directory: created and removed by engine; replaced by helper | Fails: C4 (`Lstat` then `Rename`; missing file accepted) | Fails: C4 (engine gives up, unit continues) | Unique name per request, so no two requests share a file: holds | Factory reset: helper returns 1, engine answers 503: holds | 20 s engine wait, 10 s tool, 180 s unit: bounded; C5 for pile-up | C4 | No test |
| Saved configuration and secrets: read by `statusView`, `peerConfig`; written by saves | Fails: C7; C6 for the status join | Fails: C7 (audit write between reads) | Each read is one snapshot; the pair is not | Holds otherwise | Holds | n/a | No overlap test |
| `keypair` handler | Stateless, `crypto/rand`: holds on all obligations | | | | | | |
| `networkGroup()` (reads `/run/systemd/netif`, group files) | Holds: boot runs before networkd, falls back to group files; a zero gid is refused | Holds | n/a | Holds | Holds | Holds | Covered by hook |
| `Teardown` with `changedWireGuard(set, keep)` | Holds: `keep` has no WireGuard file, so nothing to recreate; devices are removed by the existing from-only loop | | | | | | |
| UI poll (`useVisiblePoll`) | n/a | Unexamined: whether a late response overwrites a newer one in `useResource` | n/a | C5 | C5 | Unexamined | Unexamined |

## 3. Outside my lens

- `changedWireGuard` recreates the whole device for any file difference, including adding a peer; a narrower
  update (`wg syncconf`-style) would not drop the other peers.
- `statusView` reports `applied` against the saved configuration, not the live generation.

## Not checked

- systemd behaviour (transient unit survival after the client dies; networkd reload against a link being
  removed): from memory only.
- `web/src/useResource.ts` response ordering, `WireGuardScreen.tsx` save and export overlap, and the web tests.
- `internal/config` save path concurrency (`vpn_wireguard_changes`, unique index, `rebaseValidation`).
- `o.unmet` in detail (whether a recreated `wg*` device is ever required for verification).
- The integration tests (`wireguard_integration_linux_test.go`).
