# andaru#263 — lens: resource bounds and lifetime (discovery stage)

Nothing was run; every finding is from reading `git diff base pr` and the code around it.

## 1. Candidates

### C1 — Cancelled or timed-out status request leaves a `wg-status-*.json` file in the state directory forever
- Impact: **Medium** (unbounded growth of persistent storage; High if it fills `/var/lib/andaru`, because the
  configuration store lives there). Reach: **default** for the slow leak (tab closed, page reloaded, network drop, the
  UI's 30 s read timeout), **hostile** for the fast one (a `vpn.read` holder who opens and aborts requests in a loop).
  Confidence: **likely**.
- Where: `internal/engine/wireguard_api.go:378-394`, `cmd/andaru/wgstatus.go:51-55,69-78`,
  `internal/engine/runner_linux.go:69-85`.
- What is wrong: the engine creates `wg-status-<rand>.json`, runs the helper through
  `systemd-run --wait --collect`, and removes the file in a `defer`. Cancelling the context kills only the
  `systemd-run` client; the transient unit keeps running (up to `RuntimeMaxSec=180`). The helper accepts a missing
  output path (`os.IsNotExist` passes at `wgstatus.go:53`) and publishes with `os.Rename(tmp, outPath)`, which
  creates the file again after the engine removed it. Nothing ever removes it: there is no start-up sweep.
- Scenario: request context ends (client disconnect, or `wireguardStatusWait` 20 s expires while PID 1 is slow to
  start the unit) while the helper has not yet renamed. Engine returns and removes the file. Helper finishes, renames:
  a root-owned `wg-status-*.json` now stays in the state directory. Each one is the full status JSON (up to
  megabytes with many peers). Repeats for every cancelled request.
- Reasoning: the two sibling verbs do not have this hole. `addon-log` opens the existing file with
  `O_WRONLY|O_TRUNC` and no `O_CREAT` (`cmd/andaru/addon_realize.go:174`), so a removed file stays removed.
  `cert-sync` and `addon-bus-tokens` sweep their leftovers at start (`pki_api.go:67`, `addon_bus.go:196`). The
  integration test checks for a leftover only on the success path (`wireguard_integration_linux_test.go:176-184`).
- Would settle it: call the endpoint with a context cancelled before the fake `status` function writes, then let it
  write; list the state directory.

### C2 — Helper's own temporary file `.wg-status-*` leaks when the helper is killed; an engine crash leaks the outer file
- Impact: **Low**. Reach: **latent**. Confidence: **likely**.
- Where: `cmd/andaru/wgstatus.go:69-78`; `internal/engine/wireguard_api.go:378-384`.
- What is wrong: cleanup is `defer os.Remove` only. A helper killed between `CreateTemp` and `Rename`
  (`RuntimeMaxSec`, OOM, shutdown) leaves `.wg-status-<rand>` in the persistent state directory. An engine killed or
  restarted mid-request leaves `wg-status-<rand>.json`. No sweep exists for either pattern.
- Scenario: engine restart (update, crash) while a status poll is in flight; one file stays per occurrence.

### C3 — Status has no concurrency bound, no single-flight and no cache: one privileged transient unit per GET, and cancellation does not stop it
- Impact: **Medium** (the helper is described as cheap and lock-free, but each call costs a PID 1 transient unit,
  a root process, a `wg` child, and up to 4 MiB read plus the parsed copy in the engine). Reach: **supported** for
  several operators or tabs, **hostile** for a `vpn.read` holder. Confidence: **likely** (no engine-wide rate limit
  was looked for; see "Not checked").
- Where: `internal/engine/wireguard_api.go:325-331,373-394`; `internal/engine/runner_linux.go:75-84`.
- What is wrong: every `GET /api/v1/status/vpn/wireguard` (and `HEAD`) starts
  `andaru-realize-wg-status-<nanos>`. Requests that are aborted still run their unit to completion (see C1), so the
  number of live units is bounded by request rate × helper duration, not by the number of connected clients. The 20 s
  engine wait bounds the request, not the unit (180 s).
- Scenario: N browser tabs on the WireGuard screen give N units per 15 s. A script issuing and dropping requests
  gives an unbounded number of concurrent root helpers and units inside PID 1.
- Would settle it: check for a shared rate limiter in front of status routes; count units under a burst.

### C4 — The 4 MiB status read cap can be exceeded by a configuration the schema admits; the read truncates silently and the whole status turns into a 503
- Impact: **Medium** (status for every interface is lost, with a misleading "unexpected end of JSON input" in the
  journal). Reach: **supported**, at the top of the range. Confidence: **suspicion**.
- Where: `internal/engine/wireguard_api.go:390-393`; `internal/engine/web_api.go:214-221`;
  `internal/generation/wgstatus.go:27-36` (`AllowedIPs` in the hand-over); limits in `internal/config/schema.json`
  (100 interfaces, 256 peers each, 64 allowed IPs each) and `internal/config/model.go:12` (`documentLimit = 4 << 20`).
- What is wrong: the cap is in bytes of helper JSON, the admitted size is in bytes of configuration JSON, and the
  two are not the same unit. Recomputed per peer with one IPv4 allowed IP:
  configuration ≈ 170–180 bytes (id 53, name ≥ 11, enabled 15, publicKey 59, allowedIps ≈ 30, routeAllowedIps 23);
  helper JSON ≈ 185–245 bytes (publicKey 59, endpoint up to 60 for a roamed IPv6 endpoint that the configuration need
  not hold, allowedIps ≈ 30, latestHandshake 29, rxBytes/txBytes up to 31 each and growing with traffic, online 14).
  At the schema's 25,600 peers the helper output is ≈ 4.7–6.3 MB. A configuration of ≈ 17,000–22,000 peers still fits
  the 4 MiB document limit and already exceeds the status cap. `readFileNoFollow` does not report truncation, so the
  failure is a JSON syntax error, not a size error.
- Also: the helper sends every peer's `allowedIps` (up to 64 × ≈ 46 bytes ≈ 2.9 kB per peer), which `statusView`
  never reads. That is most of the payload for peers with many prefixes.
- The helper side has no cap at all: `exec.Cmd.Output()` buffers the whole `wg show all dump` (which also holds
  private and pre-shared keys) and `json.Marshal` builds a second copy.
- Would settle it: feed `ParseWireGuardDump` a dump of 22,000 one-prefix peers with large counters and IPv6
  endpoints, measure the JSON, and confirm a configuration of that size passes `documentLimit`.

### C5 — A retried placement skips the WireGuard device delete, so the kernel keeps peers and keys the restored configuration no longer has
- Impact: **High** (a peer that should be gone keeps tunnel access; old key stays live). Reach: **latent**
  (needs a placement that fails part-way and is retried; the code names "/run full" as a retry cause at
  `runner_linux.go:58`). Confidence: **likely**.
- Where: `internal/generation/realize.go:330-386` (`changedWireGuard`), its callers at `:775`, `:834`, `:935`, and
  `internal/generation/ownership.go:221`.
- What is wrong: "changed" is decided by comparing the files on disk with the target, before `place`. If `place`
  fails after it has already written a device's `.netdev`/`.key`/`.psk`, `settle` does not run, so nothing is
  deleted. On the retry (rollback unit has `Restart=on-failure`), the disk already equals the target for that
  device, so it is not in the list, and `networkctl reload` alone does not drop removed peers or changed keys (the
  PR's own premise). The kernel state is never released although the pointers say the old generation is live.
- Scenario: rollback of a generation that added peer P to `wg0`. First attempt writes `wg0`'s files, then fails on a
  later file (ENOSPC on `/run`). Retry succeeds; `wg0` is judged unchanged; P stays in the kernel. The status view
  shows P as an unnamed applied peer.
- Related, same function: a failed `networkctl delete` is only logged (`realize.go:393-396`) and the apply still
  reports success with the stale device.
- Would settle it: in the realizer test bench, fail `place` once after the WireGuard files, retry, and assert a
  `networkctl delete wg0` was run.

### C6 — Per-poll journal volume from transient units
- Impact: **Low**. Reach: **default**. Confidence: **suspicion**.
- Where: `web/src/screens/WireGuardScreen.tsx:60,192` (15 s poll), `internal/engine/runner_linux.go:83`.
- What is wrong: `--quiet` silences `systemd-run`, not PID 1. Each poll logs the unit's start and deactivation
  (2–3 journal lines). One visible tab ≈ 5,760 polls/day ≈ 11,500–17,000 lines/day, for as long as the screen is
  open. Journal rotation bounds storage, but the lines push out other history.
- Would settle it: run one `systemd-run --quiet --wait --collect` and read the journal.

### C7 — Realizer cost grows quadratically with rendered files, inside fixed 45 s / 20 s budgets
- Impact: **Low** (Medium if it makes an apply or a rollback time out). Reach: **supported**, upper range.
  Confidence: **suspicion**.
- Where: `internal/generation/realize.go:238-240` (`has`, linear), used per file in `place` (`:287`) and `settle`
  (`:403`); `networkGroup` at `:195-217` called once per `0640` file in `files` (`:182-187`); limits at `:28-30`.
- What is wrong: this change makes the file count scale with peers (one `.psk` per peer with a pre-shared key; up to
  256 per interface, ≈ 22,000 within the document limit). `place`/`settle` are O(files²) string compares
  (22,000² ≈ 4.8 × 10⁸). Each key file also costs a `stat`, and, where `/run/systemd/netif` is absent or root-group,
  two whole-file reads of `/etc/group` and `/usr/lib/group` per file. Each changed interface adds a serial
  `networkctl delete` (up to 100). The restore budget is 20 s.
- Would settle it: benchmark `place` with 20,000 `placed` entries.

### C8 — 64-bit byte counters lose precision in the browser
- Impact: **Low**. Reach: **latent**. Confidence: **sure** (about the representation).
- Where: `internal/engine/wireguard_api.go:308-309` (`uint64`), `internal/engine/openapi.json:7815`
  (`integer`, no format or maximum), `web/src/types.ts:824-825` (`number`).
- What is wrong: values above 2^53 − 1 (≈ 9 PB) do not survive `JSON.parse`. Only display is affected.

### C9 — Client private keys stay in screen state after their peer's public key changes
- Impact: **Low**. Reach: **supported**. Confidence: **likely**.
- Where: `web/src/screens/WireGuardScreen.tsx:169,223,233,607`.
- What is wrong: `clientPrivateKeys` is keyed by peer public key and entries are removed only when the peer or
  interface is deleted through this screen. Editing a peer to a new public key, or a delete made elsewhere, leaves
  the old private key in memory until the screen unmounts. Bounded by the session, but it is secret material kept
  past its use.

## 2. Inventory

Obligations: O1 quantitative statements, O2 bound matches cost, O3 behaviour at limit, O4 release on every exit,
O5 no unbounded growth, O6 representation, O7 multiplicity.

| # | Resource / statement | Owner; bound; end | Verdict |
|---|---|---|---|
| 1 | Engine status file `wg-status-*.json` in state dir | engine request; none on count; `defer Remove` | O4 **fails** (C1, C2), O5 **fails** (C1). O3: missing file is recreated by helper. |
| 2 | Helper temp `.wg-status-*` | helper; none; `defer Remove` | O4 fails on kill (C2). |
| 3 | Transient unit + helper process + `wg` child per status GET | PID 1; `RuntimeMaxSec=180`, `wg` 10 s; unit exit | O4: not ended by cancellation (C1, C3). O7 **fails**: no cap on concurrent units (C3). O2: engine's 20 s bounds the wait, not the unit. |
| 4 | Status read cap `4<<20` | engine; bytes | O1/O2/O3 **suspect** (C4): cap unit differs from admitted size; silent truncation. |
| 5 | Helper `Output()` buffer of `wg show all dump`, JSON copy | helper; none; process exit | O2: no bound; holds keys; ends with process (C4 note). |
| 6 | Status response assembly (`byKey`, `seen`, `items`) | request; bounded by config (4 MiB) and capped helper output | Holds: per-request, freed on return. `IndexFunc` per interface is ≤ 100 × 100. |
| 7 | Request body cap `4<<10` for keypair / peer config | `MaxBytesReader` | Holds: endpoint ≤ 261, ≤ 8 DNS entries fit; over the cap gives 400. |
| 8 | Endpoint length `261`, DNS `≤ 8`, host ≤ 253, label ≤ 63 | handler | Holds; matches OpenAPI (`maxLength 261`, `maxItems 8`). 261 = 253 + ":" + 5 + 2 brackets. |
| 9 | Exported `.conf` text | request; bounded by 64 addresses + 64 allowed IPs + 8 DNS (≈ 6 kB) | Holds. |
| 10 | Schema limits: 100 interfaces, 256 peers, 64 allowed IPs (≤ 64 chars), 64 addresses, 64 listen segments, MTU 1280–1500, port 1–65535, keepalive 0–65535, `wg0`–`wg99` | schema + `documentLimit` 4 MiB | O1: the product (1.6 M prefixes ≈ 70 MB) is never reachable; the document limit binds first with a clear error. O6: all fit `int`; `ListenPort=`, `MTUBytes=`, `PersistentKeepalive=` take these ranges. `wg(0\|[1-9][0-9]?)` in `store.go` equals the schema's ifname pattern. |
| 11 | Validation error list cap `len(out) < 100` | `validateWireGuard` | Holds: bounded; `checkWireGuardKeys`/`unresolvedWireGuard` lists are unbounded in code but limited by peers in a 4 MiB document. |
| 12 | Secrets: interface key + per-peer PSK in scope `core` | config store; `maxSecretBytes` 8192, secrets document 4 MiB | O4: delete and replace put old references in `droppedKeys` (`changes.go:585-600`); examined only to that point, not the re-hold of kept references. O5: holds if that drop works. ≈ 150 bytes/PSK fits ≈ 27,000. |
| 13 | `vpn_wireguard_changes` table | config DB; one row per object per version | Same pattern as `route_changes`; growth equals the existing history policy. Not new behaviour. |
| 14 | Rendered files: `.netdev`, `.network`, `.key`, one `.psk` per enabled peer with a PSK | generation; bounded by config | O7: count now scales with peers (C7). O4: `place` removes files absent from the target (`realize.go:286-293`), so a disabled or deleted interface's keys leave `/run`. |
| 15 | `[Route]` entries: ≤ 256 × 64 = 16,384 per interface | renderer | Deduplicated by sort + compact; `ContainsFunc(static…)` per prefix is O(routed × static). Low cost; not reported. |
| 16 | Kernel WireGuard device state (peers, keys) | realizer; ends by `networkctl delete` | O4 **fails** on a retried placement (C5); delete failure only logged. |
| 17 | `writeAtomicOwned` temp `.tmp-*` | realizer | Holds: removed on every error path including a failed chown (`store.go:167-172`). |
| 18 | `networkGroup` lookups | realizer; one per `0640` file | O7: repeated per file (C7). |
| 19 | Time limits: status wait 20 s, `wg` 10 s, unit 180 s, activate 45 s, restore 20 s | — | O1: 10 s < 20 s only if PID 1 starts the unit within 10 s; otherwise C1. Delete loop shares the 45 s / 20 s budgets (C7). |
| 20 | `WireGuardOnline = 180 s` ("three minutes without a handshake means gone") | `wgstatus.go:13` | Statement not checked against WireGuard's timers (outside lens). Arithmetic: `now.Sub` saturates, no overflow. A handshake in the future counts as online. |
| 21 | Dump number parsing: port `Atoi`, handshake `ParseInt 64`, rx/tx `ParseUint 64` | parser | O6 holds in Go; fails in the browser above 2^53 (C8). |
| 22 | UI status poll 15 s, visible tabs only | `useVisiblePoll` | Holds: interval and listener cleared on unmount; `refresh` skips while a request is out, so no pile-up from one tab. Cost per poll is C3/C6. |
| 23 | UI download blob URL | `triggerDownload` | Holds: revoked on a timer. |
| 24 | UI QR encoder: byte mode, level L, versions 1–40 | `qr.ts:286-301` | O3 holds: 2,953 bytes fits version 40 (23,644 ≤ 23,648 bits), 2,954 does not and throws; the modal catches and shows "too large". Count-bits switch at version 10 is right. |
| 25 | UI secrets in memory: `clientPrivateKeys`, editor `privateKey`/`pskValue`, export `generated` text with PSK | React state; unmount | Editor and export state end with the modal. `clientPrivateKeys` is C9. |
| 26 | Audit record per PSK export | audit store | One record per export, existing store's policy. Not examined further. |
| 27 | PR body: "Lock-free `wg-status`" | — | True for the generations lock; it still serialises nothing and bounds nothing (C3). |
| 28 | PR body: "deduplicated `[Route]` entries" | — | Holds (row 15). |

## 3. Outside my lens

- `statusView` overwrites the saved `publicKey`/`listenPort` with the kernel's and lists kernel peers that are not
  saved; a foreign `wg*` device with the same name would be reported as Andaru's.
- The helper's `wg show all dump` output holds private and pre-shared keys in the root helper's memory; on a `wg`
  failure the helper prints `exit.Stderr` to the journal.
- `formatClientEndpoint` is first called with port 51820 only to validate, then again with the real port.
- `Content-Disposition` filename is built from `ifname` and peer id without quoting (both are pattern-bound).
- A failed `networkctl delete` of a changed device is logged, and the apply reports success.
- A handshake timestamp in the future makes a peer "online".

## Not checked

- Whether the web tier or the engine has a general rate limiter or per-session request cap (decides C3's reach).
- Whether the web tier cancels the upstream request on browser disconnect (decides how often C1 happens by default).
- Whether kept secret references are re-held correctly after `droppedKeys` on replace (row 12).
- Generation store retention and on-disk size per generation with thousands of `.psk` files.
- `web/src/qr.ts` beyond the capacity loop; `RoutesScreen.tsx`; the man pages and `docs/dev/core-api.md` for
  quantitative claims.
- Nothing was executed; all figures are computed by hand from field sizes.
