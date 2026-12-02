# andaru#263 — lens: failure paths (discovery stage)

Nothing was run; all candidates come from reading `git diff base pr` and the surrounding code. Line numbers are in the `pr` tree.

## 1. Candidates

| # | Impact | Reach | Sure? | Where | What is wrong |
|---|---|---|---|---|---|
| C1 | High | supported | sure (code path), likely (trigger) | `internal/generation/realize.go:391-397` (`settle`) | A failed `networkctl delete <wgN>` is only logged; the apply still reports success with stale peers/keys in the kernel, and no later apply repairs it. |
| C2 | High | supported | likely | `internal/generation/realize.go:330-386` (`changedWireGuard`), callers `:775`, `:834`, `:935` | "Changed" is computed from the files on disk before `place`. A retry after a partial failure sees the disk already equal to the target and skips the recreate. |
| C3 | Medium | default | likely | `internal/generation/realize.go:577-585` (`connected`), `:834-840` (`swapAndVerify`) | Nothing verifies that a WireGuard device exists after the delete + reload. A tunnel that fails to come back is reported as a successful apply. |
| C4 | High | supported | likely | `internal/generation/realize.go:298-325` (`wireguardOwner`) | The owner test is only `HasPrefix(name, "wg")`, not `wg0..wg99` as its comment says. A non-WireGuard netdev whose name starts with `wg` is deleted and recreated when its `.netdev` changes. |
| C5 | High | latent / supported | suspicion | `internal/generation/realize.go:183-187` (`files`), `:196-217` (`networkGroup`) | An unknown `systemd-network` group fails `files()` for the whole generation, not only its WireGuard keys. |
| C6 | Medium | latent | suspicion | `internal/config/wireguard.go:445,450` (`realizedWireGuardSecrets`), `:511` (`WireGuardPresharedKey`); `internal/render/wireguard.go:134-142` | A resolved reference whose secret is absent from the secret document yields `""`, which is treated as data. |
| C7 | Low | default | sure | `web/src/screens/WireGuardScreen.tsx:475-495`, `:194-200` | When the status call fails, enabled peers show "Not applied" (no data yet) or keep stale "Online" badges (data from an earlier poll). |
| C8 | Low | latent | suspicion | `internal/engine/wireguard_api.go:378-394`, `cmd/andaru/wgstatus.go:163-172` | Stray files can accumulate in the state directory after a timeout or kill. |
| C9 | Low | default | likely | `internal/engine/wireguard_api.go:331-336`, `internal/engine/runner_linux.go:69-84` | The status failure message points at the engine journal, but the helper's stderr goes to the transient unit; each status poll also starts one transient unit. |
| C10 | Low | supported | likely | `web/src/screens/WireGuardScreen.tsx:216-250` | After a 412 on peer delete the dialog keeps the stale interface object, so a retry fails again until the dialog is reopened. |
| C11 | Nit | default | sure | `web/src/screens/WireGuardScreen.tsx:1283-1296`, `:1251-1258` | Wrong cause in two messages. |
| C12 | Low | supported | sure | `internal/generation/realize.go:205-214` | `networkGroup` discards the read errors of the group files, so the final message hides the real cause. |

### C1 — failed device delete is hidden, revocation silently not applied
- **Scenario:** apply a generation that removes a peer (or rotates a key, or changes port/MTU) on a running `wg0`. `networkctl delete wg0` fails (networkd restarting, D-Bus timeout, context deadline). `settle` logs a warning and runs `networkctl reload`, which by the PR's own premise keeps the existing netdev's stale peers and keys. The apply returns success and the generation goes live.
- **Wrong outcome:** the revoked peer can still connect, while the UI and API report the change as applied. The next apply compares disk to target, finds them equal, and never recreates the device. The state lasts until reboot or another change to that interface.
- **Reasoning:** the same warn-and-continue is correct for the existing "device whose .netdev is gone" loop, where a missing device is harmless. Here the delete is the only mechanism that delivers the PR's stated guarantee ("peer revocations, key rotations ... take effect immediately").
- **Settle it:** stub `Run` to fail `networkctl delete` in `wireguard_test.go` and check what `Activate` returns.

### C2 — retry after partial failure skips the recreate
- **Scenario A (rollback):** generation N added a peer without a PSK, so the file set is unchanged and only `.netdev` content differs. Rollback attempt 1: `place(from, target)` writes the `wg0` files back, then fails on a later file (`/run` full — the code's own comment names this case) or at `place:remove`. The generation stays pending; the timer unit retries (`Restart=on-failure`). Attempt 2: `changedWireGuard` reads the disk, sees it equal to the target, returns nothing. Reload runs, the rollback is recorded as `RolledBack`, and the kernel still holds the unconfirmed peer.
- **Scenario B (rollback, delete + reload both fail):** attempt 1 places the files, the delete fails (C1), the reload fails, giving "files restored, reload failed". Attempt 2 computes no devices, reloads successfully, and leaves the stale device.
- **Scenario C (activate):** `place(previous, next)` writes the WireGuard files and then fails. The restore computes `changedWireGuard(next, restored)` against a disk that holds `next`, and deletes a device whose kernel state never changed: an unneeded tunnel flap.
- **Reasoning:** the decision is derived from mutable disk state, not from what the kernel runs, and it is recomputed after the state it depends on was already changed by the failed attempt. Only content-only changes are exposed; a differing file count compares manifest paths and still triggers.
- **Settle it:** a test that calls the rollback `restore` twice with `place` failing after the WireGuard files the first time.

### C3 — recreate failure is not noticed
- **Scenario:** the device is deleted, then networkd cannot recreate it: wireguard kernel module absent, listen port held by another socket, or an empty key file (C6). `connected()` only lists physical and PPP interfaces, so `swapAndVerify` passes. The render has no kernel-support fact for WireGuard, unlike `/dev/ppp` for PPPoE (`KERNEL_SUPPORT_MISSING`).
- **Wrong outcome:** the apply succeeds and can be confirmed with the tunnel down. A previously working tunnel is lost by an apply that reported success. The only signal is `active: false` on the status endpoint, shown as "Not applied". Routes for the peers' prefixes vanish with the device, so that traffic follows the default route, subject to forward policy.
- **Mitigation seen:** the confirm timer rolls back when the operator manages the host over that tunnel and cannot confirm.
- **Settle it:** check whether any post-reload step waits for the `wg*` link; I found none.

### C4 — non-WireGuard devices named `wg*` are deleted on change
- **Scenario:** a bridge, VLAN or bond link named for example `wglan` or `wg-br` has its `.netdev` content changed by an apply. `wireguardOwner` returns it, `changedWireGuard` lists it, and `settle` runs `networkctl delete wglan` before the reload.
- **Wrong outcome:** an outage of that bridge/VLAN/bond and everything on it. Before this PR a changed netdev was only reloaded.
- **Reasoning:** `render/wireguard.go:55` (`taken`) exists because other device kinds can hold such names, so the realizer cannot infer the kind from the name prefix. The path regex in `store.go` (`wg(0|[1-9][0-9]?)`) is stricter than this function.
- **Settle it:** check the link-name schema for whether `wg…` names are accepted for other kinds; confirm with a `changedWireGuard` test on `50-andaru-wgbr.netdev`.

### C5 — group lookup failure takes the whole generation down
- **Scenario:** `/run/systemd/netif` is absent or owned by gid 0, and neither `/etc/group` nor `/usr/lib/group` names `systemd-network`. `files(g)` returns an error for any generation that holds a `0640` file.
- **Wrong outcome:** `files()` is used by `Boot`, `live()`, `fallback()` and `restorable()`. At boot the confirmed generation is skipped as unusable and the host may end fenced. `Activate` of any later generation fails in `live(p)`. Rollback to such a generation falls through to last-known-good or "nothing to restore". One missing group lookup blocks all networking, not just the tunnel.
- **Reasoning for suspicion only:** `andaru-network-boot.service` runs after `systemd-tmpfiles-setup`, which normally creates `/run/systemd/netif` with the right group, so the default image probably never hits it. I did not verify the image's tmpfiles or group files.
- **Settle it:** on the image, check `stat /run/systemd/netif` before networkd starts and `grep systemd-network /etc/group /usr/lib/group`.

### C6 — absent secret treated as an empty key
- **Scenario:** an interface or peer holds a resolved reference, but the `core` scope has no entry under that name (store invariant broken, or a restore path that does not check it).
- **Wrong outcome (apply):** `realizedWireGuardSecrets` puts `""` in the input map, `secretFile` finds the key present and raises no `SECRET_UNAVAILABLE`, and a key file containing only a newline is placed. networkd cannot build the device; see C3 for why nobody is told.
- **Wrong outcome (export):** `WireGuardPresharedKey` returns `""` with no error. The handler records `vpn.wireguard.psk_exported` as success and sends `PresharedKey = ` (empty) in the client config.
- **Settle it:** establish whether `validateSecrets` or a store invariant guarantees that every resolved held secret exists; if it does, this is latent only.

### C7 — status failure displayed as a state
- With no status data, `statusByIfname` is empty, so every enabled peer falls to the `Not applied` branch. `useResource` keeps the previous data on error, so after one good poll the badges keep showing "Online" with old counters for as long as the failure lasts. The orange "Live WireGuard status unavailable" alert is shown in both cases, so the user is told, but the per-peer cells state something untrue.

### C8 — stray files in the state directory
- The engine's 20 s timeout cancels `systemd-run --wait`, but the transient unit can keep running. If it renames onto the path after the engine's deferred `os.Remove`, a `wg-status-*.json` stays forever. A helper killed between `CreateTemp` and `Rename` leaves `.wg-status-*`. An engine crash between its `CreateTemp` and the deferred remove leaves an empty file. I saw no start-up sweep. The helper's own 10 s limit on `wg` makes the first case need more than 10 s of unit start-up lag.

### C9 — cause not where the message points
- `statusView` logs `a.status`'s error and tells the user to "inspect the engine journal". With `--quiet --wait`, the helper's stderr (the `wg` error text) is in the transient unit `andaru-realize-wg-status-<nanos>`, and the engine most likely logs only the exit status. Each poll (15 s per visible UI tab) starts one such unit, so a persistent failure writes one failed-unit record per poll per viewer.

### C10 — stale delete target
- On 404/412 the screen reloads the config, but `deleteTarget` still holds the old `iface` with its old version and peer list. Pressing delete again sends the same `If-Match` and the same stale peer list, and fails again.

### C11 — wrong cause in messages
- A clipboard failure is shown under the alert title "Could not generate client config".
- Any exception from `encodeQr`/`qrSvgPath` is shown as "Configuration is too large for a QR code".

### C12 — swallowed read errors
- `data, _ := os.ReadFile(r.Root + file)` drops permission and I/O errors, and a failed `Stat` of `/run/systemd/netif` is not reported either. The operator only sees "the systemd-network group, which reads WireGuard keys, is unknown".

## 2. Inventory

Obligations: O1 followed to its end, O2 prior effects accounted for, O3 caller told the truth, O4 real cause named, O5 bounded, O6 fallbacks, O7 unexpected failures contained, O8 absent/malformed data.

| Row | Operation | Verdict |
|---|---|---|
| R1 | `settle`: `networkctl delete` of changed WireGuard devices | O1, O3 fail (C1). O5 holds: one attempt per device per apply. |
| R2 | `changedWireGuard`: disk reads, decision before `place` | O2 fails (C2). A read error counts as "changed", which is the safe direction. O7: kind inferred from name (C4). |
| R3 | `settle`: `networkctl reload` after a delete | O1 holds for the reload itself: error returned, Activate restores, Rollback stays pending and retries. O2 fails for the device state on retry (C2). |
| R4 | Recreate of the device by networkd after reload | O1, O3 fail: not observed (C3). |
| R5 | `files()` / `networkGroup()` | O1 suspicion (C5), O4 weak (C12). O6: the group-file fallback is exercised only through the `networkGID` test hook as far as I saw; not confirmed. O8 holds for a malformed gid: `Atoi` failure skips the line. gid 0 on the directory is refused; a gid 0 from a group file is not (not probed further). |
| R6 | `writeAtomicOwned`: chown before rename | Holds. A chown failure returns the error, the deferred cleanup removes the temporary file, and the old target stays. Ownership is set before the file becomes visible. |
| R7 | `place` with `0640` files, partial failure | Pre-existing behaviour; the new interaction is C2. |
| R8 | `Teardown` with `changedWireGuard(set, keep)` | Holds: `keep` has no WireGuard files, so nothing is recreated; removed devices go through the existing delete loop. |
| R9 | `wgStatusVerb` / `writeWireGuardStatus` | O1, O3 hold: every failure returns exit 1 and the engine answers 503. Temporary file removed by defer. `wg` runs under a 10 s limit. Partial stray-file gap (C8). The private-key and PSK columns of the dump never leave the process. |
| R10 | `ParseWireGuardDump` | O8 holds: wrong field counts and unparsable numbers are errors, a peer before its interface is an error, empty output is an empty list. A handshake time in the future counts as online (nit, not listed). |
| R11 | Engine `runtime()` | O1, O3 hold: no realizer, create failure, helper failure, read failure and bad JSON all give 503. O4 weak (C9). O5: one helper per request, 20 s cap; stray files (C8). |
| R12 | Engine `statusView` | Store failure goes through `writeConfigurationError`. Join logic not in this lens. |
| R13 | Engine `keypair` | Holds: a random-source failure gives 503 and no partial key is returned. |
| R14 | Engine `peerConfig` with `includePsk` | Audit intent first; an audit failure gives 503 before the key is read; a key-read failure is audited as failure. O8 fails for an absent secret (C6). A response write failure after the success audit is conservative (over-reports an export), which is acceptable. The return value of `finish` is not checked — I did not read `beginAudit` to see whether it can fail. |
| R15 | `decodeBody` | Holds: oversize, unknown fields and trailing data give 400. |
| R16 | `prepareWireGuard` | Holds: a missing private key on create is a validation fault; an ID allocation failure is reported as `STORE_UNAVAILABLE`. |
| R17 | `checkWireGuardKeys` | Holds for written interfaces and changed secrets: a bad key is a field error. Absent secret gives `""`, which fails the key check here, so C6 needs an interface not written in the batch. |
| R18 | `unresolvedWireGuard` / `checkResolvedReferences` | Holds: an enabled interface or enabled peer with an unresolved key blocks the apply with a message naming the secret. |
| R19 | `realizedWireGuardSecrets` + render `secretFile` | O8 suspicion (C6). An unresolved or missing map entry is an error finding. |
| R20 | `history.go` `realized()` for `vpn` | Malformed `vpn` returns the unstripped value, which makes two versions compare as different: the safe direction. A missing `peers` key hits `continue` after the other deletions, which is harmless. |
| R21 | `KeptDeclaration` (`lan_closure.go`) | Unmarshal and marshal errors are returned. A reference that is not an object is left as it is for later schema validation. A key the copy does not hold becomes unresolved, which then blocks an apply of an enabled interface (R18): truthful. Not checked: whether the producer of the kept copy includes the WireGuard keys, which the comment "the copy keeps WireGuard up" depends on. |
| R22 | Restore: `checkAllWireGuardKeys` | Holds: a public key that is not the private key's is a validation fault. |
| R23 | `views.go` `acmeView` path walk | Holds: an out-of-range or non-numeric index yields no parent and the view is skipped. |
| R24 | SQLite `vpn_wireguard_changes` DDL | Additive `IF NOT EXISTS`, same pattern as `routeDDL`. Not examined beyond that. |
| R25 | UI load (`useResource`) | Config failure handled by `Loaded`. Status failure: C7. |
| R26 | UI interface and peer save | 401, 404/412 and field errors handled; failure text shown; busy flag reset in `finally`. |
| R27 | UI delete | Handled, with the stale-target gap (C10). |
| R28 | UI key generation | Failure reported through `reportError`; no partial state is set. |
| R29 | UI export, QR, copy, download | Export failure reported. Cause wording: C11. |
| R30 | `api.ts` `requestRaw` refactor | Body-read failure and abort keep the previous behaviour for blobs; the text reader takes the same path. Not traced into `send`. |
| R31 | Render: name collision, missing management segment | Error findings with paths. An enabled route through a disabled interface renders nothing (see Outside my lens). |
| R32 | `realize` precheck for `wg-status` during a factory reset | Returns 1, so the engine answers 503: truthful. |

## 3. Outside my lens

- `wireguardOwner` prefix check versus the `wg0..wg99` it documents (reported as C4 because the consequence is an outage; a correctness lens may own it).
- `realized()` replaces each `presharedKeyRef` with `true`: swapping the PSK secrets of two peers leaves both the realized form and the secret map unchanged, so `SameRealization` may call a real change a no-op.
- An enabled route whose target is a disabled WireGuard interface is silently not rendered.
- The PSK export audit names the interface ID, not the peer.
- `writeWireGuardStatus`: `Lstat` followed by `Rename` is a check-then-use on a path inside the state directory.
- Status polling starts a privileged transient unit per request with no rate limit or coalescing.
- A handshake timestamp in the future counts as online.

## Not checked

- Nothing was executed; no candidate is reproduced.
- `internal/config/schema.json`, `openapi.json`, golden files, man pages, docs, `qr.ts`, `RoutesScreen.tsx`, `Shell.tsx`, and all test files.
- `beginAudit`/`finish` internals, `readRequestBody`, `securefs.CheckAncestors`, `ApiClient.send`.
- Whether link names of other kinds may start with `wg` (C4), the image's tmpfiles and group files (C5), and the store invariant on resolved secrets (C6).
- `toward`, `fallback` and `Boot` beyond the parts that call `files`, `place` and `settle`.
