# andaru#263, lens `resources`: discovery report

Checkout read: `andaru-263` (branch `pr`), diff `base..pr`. Nothing was run; every verdict is from reading the
code. The pre-walk subagent ran and its list was used as a cross-check. Paths are relative to the checkout.

## 1. Candidates

### C1. A cancelled or timed-out status request leaves a root-owned `wg-status-*.json` in the state directory for ever

- Reach: `default` (a browser tab closed or navigated away during a poll) and `supported` (a slow PID 1).
  Confidence: `likely`.
- Where: `internal/engine/wireguard_api.go:378-388`, `cmd/andaru/wgstatus.go:51-55` and `:69-78`,
  `internal/engine/runner_linux.go:83-84`.
- What is wrong: the engine creates `wg-status-<rand>.json`, starts `systemd-run --wait --collect ... andaru realize
  wg-status <file>`, and removes the file in a `defer`. Its context is the request context plus 20 s. When that
  context ends, `exec.CommandContext` kills only the `systemd-run` client; the transient unit keeps running
  (`RuntimeMaxSec=180`). The engine then removes the file. The helper accepts a missing output file
  (`os.Lstat` + `os.IsNotExist` is tolerated) and creates it again with `os.Rename(tmp, outPath)`. Nobody removes
  that second file: the engine's `defer` has already run, and nothing sweeps `wg-status-*.json`.
- Scenario: (a) the web UI polls `GET /api/v1/status/vpn/wireguard` every 15 s; the user closes the tab or leaves
  the screen while a request is out; the proxy cancels the upstream request; the helper finishes a few
  milliseconds later. (b) PID 1 is busy (an apply, a boot) and the unit starts later than 20 s after the request.
- Consequence: one file per event in `/var/lib/andaru` (persistent disk, `StateDirectory=andaru`), each up to the
  size of the full status (public keys, peer endpoint addresses, counters). The count only grows; no code path
  deletes them, not even a restart.
- Reasoning: the neighbouring `addon-log` helper does not have this hole. It opens the engine's file with
  `O_WRONLY|O_TRUNC|O_NOFOLLOW` and no `O_CREAT` (`cmd/andaru/addon_realize.go:174`), so a file the engine already
  removed makes it fail. The WireGuard helper replaced that with create-temp-and-rename and lost the property.
- Would settle it: confirm that killing `systemd-run --wait` leaves the unit running (rests on memory of systemd
  behaviour), and that `andaru-web`'s `ReverseProxy` cancels the engine request on client disconnect.

### C2. No sweep for status temp files after a crash or kill

- Reach: `supported`. Confidence: `likely`.
- Where: `internal/engine/wireguard_api.go:378-384`; `cmd/andaru/wgstatus.go:69-73`.
- What is wrong: release depends on `defer` alone. The engine unit has `Restart=on-failure` and
  `TimeoutStopSec=5s`; a request in flight at a SIGKILL, a panic or a power loss leaves `wg-status-*.json`. The
  helper's `.wg-status-*` temp file is left when the helper is killed between `CreateTemp` and `Rename`
  (`RuntimeMaxSec`, shutdown). The two older staging patterns are swept at engine start by glob
  (`internal/engine/pki_api.go:67`, `internal/engine/addon_bus.go:196`); these two names have no sweep.
- Consequence: the same unbounded accumulation as C1, at a lower rate.

### C3. The 4 MiB cap on the status file is below what the schema admits, and it truncates silently

- Reach: `supported` (large deployments). Confidence: `likely`.
- Where: `internal/engine/wireguard_api.go:390-393`; producer `cmd/andaru/wgstatus.go:65-78` (no cap);
  `internal/generation/wgstatus.go:27-36` (`AllowedIPs` serialized).
- What is wrong: the helper writes the whole status with no limit; the engine reads at most `4<<20` bytes through
  `io.LimitReader`, which cuts the data without an error. `json.Unmarshal` then fails with an unrelated message
  ("unexpected end of JSON input") and every status request answers 503 `STATUS_UNAVAILABLE`.
- Figures: the schema admits 100 interfaces x 256 peers x 64 `allowedIps` (`internal/config/schema.json`,
  `maxItems` 100 / 256 / 64). The saved document is capped at 4 MiB (`documentLimit`,
  `internal/config/model.go:12`), so the real ceiling is what fits there. A minimal saved peer is about 150 bytes
  (id, name, public key, one prefix), so all 25,600 peers fit (about 3.8 MB). One status peer is about 200 to 250
  bytes: it repeats the public key and prefixes and adds what the configuration does not hold, namely the roaming
  endpoint (up to about 49 bytes for IPv6), three numeric fields with their names, and `online`. 25,600 x 200 to
  250 bytes = 5.1 to 6.4 MB. The cap is crossed at roughly 17,000 to 21,000 live peers.
- Consequence: past that size the WireGuard status screen and API fail permanently for every interface, also for
  the small ones, and the journal names a JSON error rather than a size limit.
- Reasoning: the unit of the limit (bytes of JSON) is not tied to the unit the schema bounds (peers, prefixes).
  `statusView` never reads `AllowedIPs` from the runtime, so the largest part of each record is carried for nothing.
- Would settle it: marshal a `WireGuardStatus` of 25,600 peers with IPv6 endpoints and measure it.

### C4. Each status GET starts a root transient unit; nothing bounds or coalesces them

- Reach: `supported` (several open tabs or API clients), `hostile` (an authenticated read-only user).
  Confidence: `likely`.
- Where: `internal/engine/wireguard_api.go:325-335`, `:373-395`; `internal/engine/runner_linux.go:69-85`;
  capability at `internal/engine/security.go` (`authz.VPNRead` on the status path).
- What is wrong: every request creates a temp file, asks PID 1 for a new unit (`andaru-realize-wg-status-<nanos>`),
  and runs `systemd-run`, `andaru` and `wg` as root, for up to 20 s. There is no single-flight, no cache with a
  short lifetime, no semaphore. The web UI protects one tab only (`refresh` skips while a request is out,
  `web/src/useResource.ts:79`); each further tab or script adds its own stream.
- Scenario: a holder of `vpn.read` (the `read-only` role has it per the spec) sends requests in a loop or in
  parallel.
- Consequence: process and PID 1 load proportional to the request rate, on the firewall itself; two journal lines
  per unit from systemd (suspicion, not checked); and each cancelled request also feeds C1.
- Reasoning: `addon-log` uses the helper only as a fallback after `EACCES`; this endpoint uses it on every call and
  is the one a screen polls.

### C5. `networkctl delete` failure for a changed WireGuard device is only logged; the apply still succeeds (`outside lens`)

- Reach: `supported`. Confidence: `suspicion`.
- Where: `internal/generation/realize.go` in `settle`, the `recreateWG` loop (about lines 391-397).
- What is wrong: the comment says `networkctl reload` keeps an existing device's stale peers and keys, so the
  device must be deleted first. When the delete fails or hits the 10 s run limit, the code logs a warning and
  continues to `reload`.
- Consequence: a revoked peer or a rotated-out key stays live in the kernel while the apply reports success.
- Would settle it: check whether the later verification step compares the kernel's peers with the rendered ones.

### C6. "Three minutes without a handshake means the peer is gone" does not hold over the protocol's whole range

- Reach: `supported`. Confidence: `suspicion` (rests on memory of the WireGuard timer constants).
- Where: `internal/generation/wgstatus.go:11-13`, `:86`; repeated in `docs/dev/core-api.md` ("a handshake within
  180 seconds").
- What is wrong: the comment says a session is renewed every two minutes while traffic flows. Only the initiator
  rekeys at 120 s. When the firewall side was the responder and traffic is mostly one-way, the other side starts
  the new handshake only at about 165 s (`REJECT_AFTER_TIME - KEEPALIVE_TIMEOUT - REKEY_TIMEOUT`), and each lost
  handshake packet adds 5 s. Handshake age can then pass 180 s for a few seconds on a working tunnel.
- Consequence: a peer with flowing traffic shows offline for one poll; the online count drops and recovers.
- Would settle it: the timer constants in the kernel's `drivers/net/wireguard/messages.h`.

### C7. Byte counters lose precision on the way to the browser

- Reach: `latent`. Confidence: `sure` about the mechanism, low reach.
- Where: `internal/engine/wireguard_api.go:308-309` (`uint64` in JSON); `web/src/types.ts` (`number`);
  `web/src/format.ts:16` (units end at `TiB`).
- What is wrong: values above 2^53 (about 8 PiB) are rounded by `JSON.parse`. Below that the display is correct;
  above 1024 TiB it shows a four-digit `TiB` figure.
- Consequence: an inexact total on a very long-lived, very busy tunnel. Counters restart at each device recreate,
  which makes the range harder to reach.

### C8. The schema's own maxima cannot be saved or applied together

- Reach: `latent`. Confidence: `suspicion`.
- Where: `internal/config/schema.json` (`maxItems` 100 / 256 / 64); `internal/config/model.go:12`;
  `internal/config/secrets.go:69-74`; `internal/render/wireguard.go:100-123`.
- What is wrong: 25,600 peers with one pre-shared key each need about 170 bytes per secret entry, about 4.35 MB,
  above the 4 MiB secret document limit, so the save fails with `errTooLarge` near 24,000 keys. With 64 IPv6
  prefixes per peer one interface is about 850 KB, so five such interfaces fill the configuration document. Each
  routed prefix becomes a `[Route]` section; a document full of prefixes renders on the order of 300,000 kernel
  routes, which networkd must install inside the 30 s verify wait and the 45 s activate limit. The loop at
  `wireguard.go:118-121` is also (routed prefixes) x (static routes, up to 1024) string comparisons per interface.
- Consequence: a configuration the schema calls valid is refused with a size error, or its apply times out and
  rolls back.

## 2. Inventory and verdicts

Obligations: 1 statements hold, 2 bound matches cost, 3 behaviour at limit, 4 release on every exit, 5 no
unbounded growth, 6 values survive representation, 7 totals count multiplicity.

| # | Resource or statement | Owner, bound, end | Verdict |
|---|---|---|---|
| 1 | Engine temp file `wg-status-*.json` (`wireguard_api.go:378`) | Engine request; `defer os.Remove` | 4, 5 fail: C1, C2. |
| 2 | Helper temp file `.wg-status-*` (`wgstatus.go:69`) | Helper process; `defer os.Remove` after rename | 4 fails on kill: C2. Normal exits are fine: the deferred remove of a renamed name is a no-op. |
| 3 | Transient unit and three processes per status GET | PID 1; `RuntimeMaxSec=180`, `wg` limited to 10 s, engine waits 20 s | 2, 7 fail: C4. 3: the engine's 20 s is shorter than the unit's life, which opens C1. |
| 4 | Status payload: `wg` output, JSON, 4 MiB read cap | Helper memory, then engine memory | 1, 2, 3 fail: C3. Helper memory is bounded by the kernel's peers, acceptable. `exit.Stderr` is capped by Go. |
| 5 | Request bodies of keypair and peer config (4 KiB, `wireguard_api.go:76`) | `readRequestBody` | Holds: 8 DNS addresses (about 400 bytes) plus a 261-byte endpoint fit; larger bodies are refused with 400. |
| 6 | `dns` at most 8, `endpoint` at most 261 | Checked before the store is read | Holds. |
| 7 | Generated key pair and PSK (`keypair`) | Response only, `no-store` | Holds: nothing is stored or logged. |
| 8 | PSK read for export | One store read; audit record written first | Holds for lifetime. Audit growth follows the existing audit store, not checked. |
| 9 | Core secrets of kind `wireguard` (private key, per-peer PSK) | `secrets.db`; dropped through `acmeSecrets` on delete and replace (`changes.go:582-600`, `:845-848`) | 4 holds: tests at `wireguard_test.go:209-222` and `:246` assert the removal. 7: C8 for the document limit. |
| 10 | Rendered `.netdev`, `.network`, `.key`, `-<peer>.psk` in `/run/systemd/network` | Realizer `place`; removed when absent from the next generation | 4 holds: `place` removes files only in `from`; `writeAtomicOwned` removes its temp file on every error (`store.go:166-171`). tmpfs, bounded by the document limit. |
| 11 | Kernel WireGuard devices | networkd; deleted when the `.netdev` leaves, recreated when a file changed | 4: C5. Delete and recreate share the verb's context, so a hung `networkctl` is bounded by the 45 s and 60 s verb limits. |
| 12 | Copies of keys in stored generations (`store.go:293`, mode 0600) | Generation store, existing retention | Not examined beyond the write; follows the existing pattern for other secrets. |
| 13 | `vpn_wireguard_changes` rows and config versions | SQLite, existing version history | Same growth as every other change table; not a new kind of growth. |
| 14 | Validation errors capped at 100 (`wireguard.go:200`) | Per save | Holds; the cap only shortens the list. |
| 15 | Validation and render cost at maxima | Per save and per render | Validation is linear with maps. Render: C8. |
| 16 | nft: interface names in zone sets, one input rule per interface | At most 100 names and 100 rules | Holds. |
| 17 | Web: status poll timer (15 s, visible tab only) | `useVisiblePoll`; cleared on unmount | Holds per tab; across tabs see C4. |
| 18 | Web: client private keys in screen state (`WireGuardScreen.tsx:169`) | Component state; dropped on unmount and on peer or interface delete | Holds. |
| 19 | Web: QR encoder, versions 1 to 20, level L | 861 data bytes, 858 of payload | 3 holds: a longer text throws, the modal shows "too large" and keeps download and copy (`WireGuardScreen.tsx:1251-1257`, `:1369`). The table values match ISO 18004 for the rows spot-checked (v15, v17, v19, v20). |
| 20 | Statement "online = handshake within 180 seconds" | `wgstatus.go:11-13`, docs | 1: C6. |
| 21 | Statement "`0640 root:systemd-network`" | Renderer and realizer | Not a cost statement; not examined (ownership lens). |
| 22 | `rxBytes`, `txBytes` `uint64`; handshake `int64`; port `int` | Parser to JSON to JavaScript | 6: C7. The Go side parses with full range. |
| 23 | Schema ranges: port 1-65535, MTU 1280-1500, keepalive 0-65535, `wg0`-`wg99` | Schema, regex in `store.go` | Hold; the generation path regex admits the same 0-99 range. |

## 3. Outside my lens

- Any edit to one peer deletes and recreates the whole device, so every other peer of that interface loses its
  session and the counters restart; the PR text says only untouched interfaces are spared.
- `peerConfig` writes the peer's `allowedIps` as the client's `Address`, which is wrong for a site-to-site peer
  whose allowed prefixes are remote networks (`wireguard_api.go:245-247`).

## Not checked

- Whether systemd leaves the unit running when `systemd-run --wait` is killed, and whether it logs each transient
  unit (C1, C4 rest on memory).
- The WireGuard timer constants (C6).
- Retention of key copies in stored generations and in backups.
- networkd behaviour and memory with very many `[WireGuardPeer]` and `[Route]` sections.
- Restore and recovery paths for WireGuard secrets (`restore_linux.go`, `recovery_linux.go`).
- Tests were read only where they settle a verdict; no test covers the 4 MiB cap, a cancelled status request or
  the schema maxima.
