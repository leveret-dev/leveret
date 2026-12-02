# andaru#263 — lens: concurrency and timing (discovery stage)

Nothing was executed; all candidates come from reading `git diff base pr` and the code around it.

## 1. Candidates

### C1 — A retried rollback/restore skips the WireGuard recreate, so the kernel keeps the unconfirmed peers and keys
- Impact: **High**. Reach: **supported** (any retry after a failed or interrupted settle). Confidence: **likely**.
- Where: `internal/generation/realize.go:330-388` (`changedWireGuard`, disk read at `:376`), callers `:935` (Rollback `restore`), `:775` (Activate's restore), `:391-397` (`settle`).
- What is wrong: "must this device be recreated?" is decided by comparing the files **on disk** with the target set. `place` then makes disk equal the target. The decision is not persisted. If the run stops after `place` but before `networkctl delete` succeeded, the next attempt reads disk == target, returns no devices, and only runs `networkctl reload`, which (per the PR's own comment at `:393`) does not update peers or keys of an existing WireGuard netdev.
- Scenario:
  1. Generation N (adds a peer / rotates a key on wg0) is activated and awaits confirmation.
  2. The deadline timer runs `rollback N`. `changedWireGuard` returns `[wg0]`, `place` restores the old files.
  3. Before `networkctl delete wg0` takes effect the run is cut: the 60 s `verbLimit` context expires (then `delete` only logs a warning and `reload` returns the error), the unit is killed (`RuntimeMaxSec=180`, service stop, OOM), or `delete` itself fails (warn-only, `:394-396`) and `reload` then fails.
  4. The generation stays pending; the timer retries (`Restart=on-failure`, `RestartSec=10`). Now disk == target, so `recreateWG` is empty. `reload` succeeds, state becomes `RolledBack`.
  5. Outcome: the kernel's wg0 still holds generation N's peers, keys and listen port, while Andaru reports the rollback as done. A peer that was meant to be rolled back stays authorised; a rolled-back key rotation stays in force.
- The same hole exists when Activate's own restore (`:775-780`) fails at settle and the timer rollback takes over: disk already equals the restored set.
- Reasoning: every other step of this code is written to be idempotent across a kill (the comments at `:923`, `:931-933` say so); this observation is the one piece of state a retry cannot rebuild. A failed `delete` being only a warning widens it: delete fails, reload succeeds, the verb reports success with a stale device.
- What would settle it: a bench test that makes `networkctl delete` or the first `networkctl reload` fail during `timerFires`, then fires again and asserts `networkctl delete wg0` ran.

### C2 — `networkctl delete` followed at once by `networkctl reload` races networkd's own handling of the link removal
- Impact: **High** (interface missing after an apply or rollback). Reach: **default** (every change to a live WireGuard interface). Confidence: **suspicion**.
- Where: `internal/generation/realize.go:392-400`.
- What is wrong: `networkctl delete` removes the link through rtnetlink and returns when the kernel acknowledged. networkd learns of it from an asynchronous `RTM_DELLINK` on its own socket. `networkctl reload` is a separate request on another channel. Nothing orders the two inside networkd. If networkd serves the reload first, it still sees wg0 as an existing netdev and does not create it; then it processes the removal and wg0 is gone, with no further reload coming.
- Scenario: edit a peer on wg0, apply. Under the losing order wg0 disappears.
  - Activate: `unmet` (`:603-616`) can read the old, still-"configured" wg0 in its first poll and pass, so the apply is reported good while the tunnel is gone; or it fails and the activation is undone for no real reason.
  - Rollback and Teardown have no verification, so the missing interface stays until the next apply that changes it. An operator who manages the box over that tunnel is locked out.
- Reasoning: the existing code only deleted devices **after** the reload, where ordering does not matter. Delete-before-reload is new and depends on networkd's event order. The PR's spike shows it works when idle; it does not show it is ordered.
- What would settle it: loop key rotations on the image under load and count missing `wg0`; or read the shipped networkd's `manager_reload`/netdev code for how a netdev whose link vanished mid-reload is treated.

### C3 — A listen port handed from one interface to another is bound while the old device still holds it
- Impact: **High** (apply succeeds, tunnel does not listen). Reach: **supported**. Confidence: **likely**.
- Where: `internal/generation/realize.go:398-412` (reload creates new devices before the "only from had" loop deletes old ones); `changedWireGuard` only recreates names present in **both** sets.
- Scenario: rename an interface `wg0` to `wg1` keeping port 51820 (ifname is editable; `rebaseValidation` handles `/ifname` replace), or delete/disable interface A and enable interface B with A's port in one apply. Validation accepts it: the port is unique inside the new configuration. Realization: `reload` creates wg1 while wg0 still exists and owns UDP 51820, so setting wg1's listen port fails with address-in-use; then wg0 is deleted. `unmet` only checks that the `.network` is bound, configured and has its address, so activation passes. wg1 keeps running without its port until its own files change again.
- Reasoning: the old and new owner of one kernel resource overlap in time; the ordering was fine for devices that share nothing, and the listen port is the first shared resource.
- What would settle it: apply such a rename on a host and read `wg show wg1 listen-port` and networkd's journal.

### C4 — A cancelled status request leaves the helper running; it recreates the result file after the engine removed it
- Impact: **Low** (root-owned files accumulate in the state directory). Reach: **default**. Confidence: **likely**.
- Where: `internal/engine/wireguard_api.go:378-394`; `cmd/andaru/wgstatus.go:51-55,69-78`; `internal/engine/runner_linux.go:75-84`.
- What is wrong: the engine creates `wg-status-<n>.json`, runs `systemd-run --wait`, and `defer os.Remove(path)`. Cancelling the context (client disconnects, 20 s `wireguardStatusWait`, engine shutdown) kills only `systemd-run`; the transient unit belongs to PID 1 and keeps running (up to 180 s). The helper tolerates a missing target (`Lstat` not-exist is accepted) and `os.Rename` creates it again. Nobody removes it afterwards; nothing sweeps `wg-status-*` or `.wg-status-*` at start.
- Other ways to the same leak: the engine exits or is restarted while a poll is in flight (the deferred remove never runs; the UI polls every 15 s per visible tab, so a restart often meets one); the helper is killed between `CreateTemp` and `Rename` (its `.wg-status-*` temp stays).
- What would settle it: a fake runner that writes the file after `runtime` returned with a cancelled context.

### C5 — Status calls are unbounded: each GET starts its own transient unit, with no single-flight or cache
- Impact: **Low** (Medium if it stalls PID 1 for applies). Reach: **default** for the cost, **hostile** for the flood. Confidence: **sure** about the mechanism, **suspicion** about harm.
- Where: `internal/engine/wireguard_api.go:325-335,373-394`; `internal/engine/socket_linux.go:311-313`.
- Scenario: every visible WireGuard tab polls every 15 s; each poll is a `systemd-run --wait --collect` unit plus `wg`, with unit start/stop lines in the journal. A holder of only `vpn.read` can issue requests in parallel; each occupies PID 1 and a root process for up to 10-20 s. Applies and rollback timers go through the same PID 1.
- Reasoning: other verbs taken off the generations lock are user-initiated; this one is driven by a timer in every browser.

### C6 — The lock-free status read sees half-built devices during an apply and reports them as the live truth
- Impact: **Low**. Reach: **default**. Confidence: **likely**.
- Where: `cmd/andaru/realize.go:169-171`; `internal/engine/wireguard_api.go:345-348`.
- Scenario: a poll lands between `networkctl delete wg0` and networkd finishing the recreate. Either wg0 is absent (`active: false`, all peers `applied: false`), or it exists unconfigured and the live values overwrite the saved ones (`item.PublicKey, item.ListenPort = live…` gives an empty key and port 0). Heals at the next poll.
- Related suspicion: if an interface vanishes between `wg`'s enumeration and its query, `wg show all dump` may exit non-zero, giving a 503 and an error-level journal line during every apply that recreates a device. Settle by checking `wg`'s exit status in that case.

### C7 — Peer export reads the interface and the pre-shared key in two separate store snapshots
- Impact: **Low**. Reach: **supported** (a save between the two reads). Confidence: **sure** that it is not atomic.
- Where: `internal/engine/wireguard_api.go:221` and `:264`.
- Scenario: admin A exports peer P with `includePsk`; admin B saves a key rotation or a new PSK for P between the two `store.read` calls. The `.conf` pairs the old interface public key, allowed IPs and keepalive with the new PSK. The file works with neither version. Also, a peer deleted in between yields a recorded failed export instead of 404 (harmless).

### C8 — Status joins the saved head with the kernel up to 20 s apart
- Impact: **Low**. Reach: **default**. Confidence: **sure**.
- Where: `internal/engine/wireguard_api.go:326-331`.
- The saved interfaces are read first, then the helper runs. A save in between is not reflected; names and IDs can be attached to kernel peers by a key that was just reassigned. Heals at the next poll.

### C9 — UI: responses that arrive after the user moved on are applied without a check
- Impact: **Low**. Reach: **default**. Confidence: **suspicion**.
- Where: `web/src/screens/WireGuardScreen.tsx:717-729` (`generateKey`), `:995-1010` (`generateClientKeys`), `:1261-1277` (`generateConfig`).
- Scenarios: (a) "Generate" is clicked, the user then types or pastes a key; the late response overwrites it (private key, public key, and in the peer editor the PSK mode). (b) In the export modal the endpoint, DNS or PSK choice is edited after "Generate"; the shown text, QR code and download still come from the earlier inputs with nothing marking them stale. (c) If the submit button is not disabled while a key is generating, a save can go out with the old key while the form then shows the new one. Settle (c) by checking the buttons' `disabled`/`loading` props.

### C10 — No test forces any of these interleavings
- Impact: **Low** (test gap). Reach: n/a. Confidence: **sure**.
- Where: `internal/generation/wireguard_test.go`, `cmd/andaru/wgstatus_test.go`, `internal/engine/wireguard_api_test.go`.
- The realizer test asserts only argv order (`delete wg0` before `reload`) on a fake runner that always succeeds. There is no test of a retry after a failed delete or reload (C1), of a port handover (C3), of a cancelled or concurrent status call (C4, C5), or of a status read during an apply (C6). No test claims to cover concurrency, so none is vacuous.

## 2. Inventory

Actors and what they share with the changed code. Obligations: O1 observation-then-action, O2 state across suspension, O3 protection complete, O4 bystanders, O5 progress, O6 lifecycle overlap, O7 tests.

| # | Actor | Shared state (R/W) | Verdict |
|---|---|---|---|
| A1 | `realize activate/rollback/confirm` (one at a time, generations lock) | `/run/systemd/network/50-andaru-wg*` (W), kernel wg devices (W via networkd) | O1 **fails**: disk compared before `place`, not durable across a retry (C1). O3 holds between realize verbs: all callers of `changedWireGuard`/`place`/`settle` run under the existing lock. O6 **fails** for port handover (C3). O5 holds: each tool call has a 10 s limit, verbs 60 s. |
| A2 | The same verb entered again after a failure (timer `Restart=on-failure`, operator retry) | as A1 | O2 **fails** (C1). |
| A3 | systemd-networkd (own event loop) | netdev objects, kernel links (R/W) | O1/O4 **suspect**: delete and reload reach it on unordered channels (C2). Key files are written whole before rename with mode and owner set on the temp file (`store.go:160-190`), so networkd never reads a half-written or wrong-owner key: holds. |
| A4 | Kernel WireGuard | UDP listen ports, peers | O6 **fails** (C3). |
| A5 | `realize wg-status` helper (root, outside the lock by design) | kernel wg state (R), `stateDir/wg-status-*.json` (W) | O3: reads only, so no lock needed for safety; result can be a mid-apply view (C6). O1: `Lstat` then `Rename` is a check-then-act, tolerated because rename replaces the name and does not follow a link. O6 **fails** on cancellation (C4). Factory reset: blocked by `resetBlocks` before dispatch, returns 1: holds. |
| A6 | Engine HTTP handlers, many at once | config store (R), `stateDir` temp files (W), PID 1 (transient units) | O5: 20 s bound on the engine side, 10 s on `wg`: holds. No bound on the number in flight (C5). O1 across two store reads (C7, C8). `keypair` shares nothing: holds. |
| A7 | PID 1 (transient units, rollback timers) | unit namespace, run queue | Unit names use `UnixNano`, a collision needs two calls in the same nanosecond: holds in practice. Units outlive the caller (C4). |
| A8 | Second admin / second browser tab | config objects by version | Saves send the object version and handle 412/404 by reloading (`WireGuardScreen.tsx:226-250`, `:789-800`, `:1071-1082`); a peer edit rewrites the whole interface but under the interface's version: holds, relying on the existing store's version check (not re-verified). |
| A9 | Config store writers (`prepareChanges`) | declaration, secrets | Uniqueness of ifname/listen port and public-key derivation happen inside the prepared change on the current state; a secret changed by another object in the batch re-derives through `changedSecrets` (`wireguard.go:360-368`): holds within one change. Serialisation of commits is the existing store's; not re-verified. |
| A10 | UI timers and in-flight requests | React state | `useResource` drops superseded responses (`latest` counter) and `refresh` skips while one is out: holds. Modal-local requests are unchecked (C9). `submitting` ref blocks double submit: holds. |
| A11 | Engine restart / power loss | `stateDir` files, `/run` | `/run` is tmpfs, so boot starts clean: holds. Engine restart leaks the status file (C4). |
| A12 | Bystander `networkctl reload` or networkd restart by another verb or an operator, between `place` and `delete` | networkd's loaded config | A reload early is harmless (existing device is not updated, ours follows). A networkd restart with changed key files on a live device: **unexamined**. |
| A13 | Teardown (factory reset) | as A1 | `keep` holds only the catch-all, so `changedWireGuard` returns nothing and devices go through the post-reload delete: holds, including on resume. |
| A14 | Boot | as A1 | Not changed by the diff; `/run` empty and no devices: holds. `networkGroup` at boot before networkd made `/run/systemd/netif` falls back to group files: holds where a group file names the group. |

O7 for all rows: no test forces an overlap (C10).

## 3. Outside my lens

- Status joins the **saved** head, not the applied generation, with the kernel; `applied`/`active` can mislead after a save without apply (correctness).
- `unmet` does not verify WireGuard listen port, peers or keys, so a device that failed to configure passes activation (correctness; feeds C2, C3).
- A failed `networkctl delete` of a changed device is only a warning, yet the apply reports success with stale peers (error handling; feeds C1).
- `wg-status` output path checks rely on the state directory being root-only; `Lstat` then `Rename` is not atomic (security).
- Reverting to an older configuration version keeps the stored `publicKey` while the secret may hold a newer private key under the same name (stale derived value; correctness).
- `files()` fails for every generation holding a WireGuard key when the `systemd-network` group cannot be found (availability at boot).

## 4. Not checked

- Nothing was run; no reproduction of any candidate.
- networkd and `wg` source for the shipped versions (decides C2 and the exit-status part of C6).
- Whether the kernel/networkd really leave wg1 without a port in C3.
- `internal/config/lan_closure.go` WireGuard copy, `internal/render/*`, `web/src/qr.ts`, `RoutesScreen.tsx`, the Linux integration tests, OpenAPI and man pages (read only as far as the list above needed).
- The existing store's commit serialisation and version check (assumed from surrounding code).
- Button `disabled` wiring for C9(c).
