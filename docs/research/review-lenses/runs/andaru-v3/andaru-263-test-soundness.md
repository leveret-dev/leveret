# andaru#263 — lens: test soundness (discovery stage)

Method: read the PR body and every test, fixture, stand-in and test script in `git diff base pr`; read the
production code and helpers each one touches. Ran in a private copy (deleted afterwards): the new Go WireGuard
tests in `internal/config` (15 runs), `internal/generation`, `cmd/andaru`, `internal/render`, `internal/engine`
(3 runs each, as root, umask 0022) — all pass, no flake seen — plus one probe test for candidate 1. Vitest and
the `integration`-tagged tests were not run.

## 1. Candidates

| # | Impact | Reach | Sure? | Where | What is wrong |
|---|---|---|---|---|---|
| 1 | Medium | default | sure (probed) | `internal/config/wireguard_test.go:209-224` (`TestWireGuardReferences`, cases `zone`, `segment`, and the "Disabled, it is still referenced" step) | Setup does not create the situation named. Deleting `lanZone` or `wanSeg` from `seededState` is refused with `VALIDATION_FAILED` when no WireGuard interface exists at all. |
| 2 | Medium | default | sure | `internal/render/nft_integration_linux_test.go:454-462` (`TestWireGuardFilterLoads`) vs `scripts/ci/root-tests.sh` last line | The new integration test is never selected by CI. |
| 3 | Medium | supported | suspicion | `internal/render/tools_integration_linux_test.go:197-201` | Expected log text `<dev>: Created.` may not be what networkd prints; the test is a lab proof CI does not run, and the PR's verification list does not include it. |
| 4 | High (if the assumption is wrong) | default | suspicion | `internal/generation/realize_test.go` `fakeNetworkd.run` (`networkctl delete` / `networkctl reload` / `apply`), relied on by `internal/generation/wireguard_test.go:68-108` | Stand-in assumes real networkd recreates a deleted WireGuard device on `reload` even when its `.netdev` is unchanged. Nothing checks that against real networkd. |
| 5 | Low | default | likely | `web/src/screens/WireGuardScreen.test.tsx:81-85,129-151,244` | List stand-in keeps answering `version: '2'` after the PUT answered `version: '7'`; the test then asserts `If-Match` `"<id>.2"`. |
| 6 | Low | default | likely | `internal/generation/realize_test.go` `fakeNetworkd` (`ip -d -j address show`, `apply`), used by `withWireGuard` | Fake reports `wg0` as an Ethernet VLAN that is `UP` with a MAC, and creates it whatever the key file holds. |
| 7 | Low | supported | suspicion | `internal/generation/wireguard_test.go:126-152` (`TestWireGuardGroupFromNetworkdRuntime`) | Which assertions run depends on the temp directory's gid and on euid; the root branch does `os.Chown(dir, 0, 997)`. |
| 8 | Low | supported | suspicion | `cmd/andaru/wgstatus_test.go:14-47` with `cmd/andaru/wgstatus.go:56-60` | As root the test's verdict depends on who owns every ancestor of `TMPDIR`. |
| 9 | Low | default | likely | `internal/engine/wireguard_integration_linux_test.go:45-52` | `status` stand-in writes the engine's file in place; the real helper replaces it by create-temp-and-rename after path, name and ancestor checks. |
| 10 | Low | latent | suspicion | `internal/config/wireguard_test.go:164-171` and `:214-218` | Subtests run a refused batch on a shallow copy of `savedState`; only `Secrets` is cloned, and in `TestWireGuardReferences` nothing is. |
| 11 | Nit | default | sure | several (listed below) | Failure output or guards that would hide the cause. |

### Detail

**1. Reference tests pass without the reference.**
Scenario: remove the zone and `allowListenSegments` reference checks for `vpn.wireguard` from the store. Cases
`zone` and `segment` still pass, and so does the final "Disabled, it is still referenced" assertion.
Evidence: a probe on a fresh `seededState(t)` with no WireGuard object returned, for both deletes,
`VALIDATION_FAILED … Object seg_00000000-0000-4000-8000-000000000002 remains referenced or invalid.` With the
interface present the fault merely gains a second detail naming the `wg_…` object. The test calls
`requireFault(t, e, "VALIDATION_FAILED")` and looks at nothing else, so it cannot tell the two apart. Only the
`interface` case (delete of an interface a route names) is isolated.
Side note in the same test: the `interface` case sends the state version (`s.Version`) as the object's
`expectedVersion`; they are equal only because one batch created it (probe: both `8`).

**2. `TestWireGuardFilterLoads` runs nowhere in CI.**
`root-tests.sh` runs `render.test` with `-test.run "FilterInNamespace|NftScriptIsValid|ServiceGoldensPassTheirTools|DHCPv6GoldensPassKea|PPPoESessionInNamespaces|ProxyARPInNamespace|RoutedBlockInNamespace|ProxyNDPInNamespace"`.
`WireGuardFilterLoads` matches none of these. The unprivileged job does not build the `integration` tag, and
`newLab` skips without root anyway. `TestNftScriptIsValid`, which CI does run, globs only
`testdata/filter-*.links.json`, so the `wireguard` fixture's filter is not checked by `nft` there either.
Outcome: no CI job ever hands the rendered WireGuard zone sets or `udp dport` rules to nft. The PR body's
verification list (`-tags=integration ./internal/config ./internal/engine`) leaves `./internal/render` out too,
so the test may never have been executed.

**3. `": Created."` expectation.**
The added loop fails the test unless the log contains `wg0: Created.`. My recollection of systemd's
`netdev_create_handler` is `log_netdev_debug(netdev, "Created")`, which prints `wg0: Created` with no full stop;
I could not confirm it here (no `strings` on this host, and I did not run networkd). If so the test fails on
every run for the `wireguard` fixture. Two further dependencies of that check: the kernel must offer WireGuard
inside the `unshare -n` namespace, and networkd must finish creating the device within the script's
`timeout 5`. Also, as I recall that handler, the same line is printed when the device already existed, so it
does not show the key was read, which the comment claims. Settles it: run
`TestNetworkdAcceptsRenderedFiles` once as root on the image's systemd.

**4. Fake networkd recreates on reload unconditionally.**
`networkctl delete X` in the fake drops the device; `networkctl reload` runs `apply()`, which re-adds a device
for every `.netdev` on disk. The key-rotation scenario the test exercises changes only `50-andaru-wg0.key`; the
`.netdev` text is identical. Whether real networkd (the image's version) creates the device again on `reload`
when the `.netdev` file it already loaded is unchanged is exactly the behaviour the production change depends
on, and the fake grants it for free. The test asserts only the order of commands in `argv`. If real networkd
does not recreate it, a key rotation or peer removal leaves the tunnel deleted until the next boot, and every
test here still passes. Settles it: in a lab, `networkctl delete wg0 && networkctl reload` with an unchanged
`.netdev`, then `ip link show wg0`.

**5. Version does not advance in the list stand-in.**
The PUT handler updates `currentIface` and answers `version: '7'`, but the list handler always wraps it as
`{ version: '2', … }`. The screen reloads the list after a save, so the asserted `If-Match` of `"<id>.2"` is
the pre-edit version. A screen that kept a stale version after an edit (a real server would answer 412 to the
delete) passes this test; a screen that correctly used version 7 from the PUT response without reloading would
fail it. The same stand-in never lists the interface created by the POST (`wg_new`), so the screen after
"Add interface" is not the state a real server would produce.

**6. `wg0` modelled as a VLAN.**
`fakeNetworkd` answers `ip -d -j address show` with `link_type: ether`, `operstate: UP`, a MAC and
`info_kind: vlan` for every device that is not `eth0`/`eth1`. A real WireGuard link is `link_type: none`, has no
address or permaddr, `info_kind: wireguard`, and `operstate: UNKNOWN`. `internal/host/links_linux.go` parses
all four fields. The `withWireGuard` comment ("an idle interface … networkd still reports it configured") is a
claim about real behaviour that the fake simply returns (`state: "configured"`). Activation's verification of
a generation with a WireGuard interface is therefore tested against a link shape that does not occur.
Also, `apply()` creates the device from the `.netdev` alone: a missing or unreadable key file, which makes real
networkd fail the device, changes nothing in the fake. Settles it: feed the verification path a real
`ip -d -j address show` capture of a WireGuard link.

**7. Environment-dependent branches.**
- Temp dir gid 0 (root, or a user whose primary group is 0): fallback assertion runs; the `997` assertion only
  when euid is 0.
- Otherwise: only "returns the directory's gid" runs; the `st.Gid != 0` guard, a fix the PR body lists, is not
  exercised.
- CI covers both (runner user in the unprivileged job, root in the privileged container), so this is not a CI
  gap. A developer running only `go test ./...` unprivileged never tests the guard.
- `os.Chown(dir, 0, 997)` fails with `EINVAL` for root inside a user namespace that does not map gid 997
  (`unshare -r`, single-id rootless containers), which turns into `t.Fatal` for an environment reason. The PR
  body mentions a "headless container environment". Settles it: run the test under `unshare -r`.

**8. Root and `TMPDIR`.**
When euid is 0 `writeWireGuardStatus` calls `securefs.CheckAncestors(stateDir)`: every ancestor of
`t.TempDir()` must be a root-owned directory, not group/other-writable unless sticky. With `TMPDIR` under a
user's home or a group-writable non-sticky directory (for example `sudo -E go test`), the first call fails with
"ancestors must be canonical root-controlled directories" before anything the test is about. The PR's own
verification command sets `TMPDIR=/tmp`, which suggests the default was a problem in the author's environment.
Passed here as root with the default temp directory.

**9. Status stand-in.**
The real `andaru realize wg-status` requires the path to be directly inside the state directory, match
`^wg-status-[A-Za-z0-9._-]+\.json$`, be a regular file, have root-controlled ancestors, and then renames a new
`0600` file over it. The stand-in does `os.WriteFile(file, raw, 0o600)` on whatever path it is given. So the
integration test does not exercise the contract between the engine's `os.CreateTemp(stateDir, "wg-status-*.json")`
name and the helper's validation, nor reading back a replaced inode through `readFileNoFollow`. I found no
mismatch by reading (the engine runs as root; CreateTemp's suffix is digits); this is an unverified seam, not a
known defect. `ANDARU_TEST_BINARY` is available to the engine suite and unused here.

**10. Shared state behind `c2 := s`.**
`savedState` holds maps and slices (`Versions`, `Config.VPN.WireGuard`, `Secrets.Scopes`). The comment at
`:165` says a refused batch may write the in-memory secrets, and the test clones them for that reason;
`TestWireGuardReferences` (`c := s`) clones nothing, and neither clones `Versions` or `Config`. Subtests come
from a Go map, so their order differs per run. If a refused batch mutates anything shared, later subtests and
the assertions after the loop see it, in a random order. Evidence against a present-day effect: 15 repeated runs
passed, and the probe showed a refused interface delete left `WG0_KEY` in the original state's secrets.
Settles it: deep-compare `s` before and after each refused `run`.

**11. Diagnostics and guards (Nit).**
- `internal/config/wireguard_test.go:174` and `:245`: `f.Details[0]` with no length check; an empty detail list
  panics instead of reporting.
- `internal/config/wireguard_test.go:362-370`: errors from `ObjectChange` and `AssignID` discarded
  (`c1, _ :=`, `_ = c1.AssignID`); a failure there surfaces later as an unrelated fault.
- `cmd/andaru/wgstatus_test.go:25`: `got.Interfaces[0].Peers[0]` panics when the peer list is empty;
  `:28` `info, _ := os.Stat(out)` then `info.Mode()` panics on a stat error.
- `internal/generation/wireguard_test.go:65` and `:133`: `info, _ := os.Stat(...)` then dereference.
- `internal/engine/wireguard_api_test.go:41`: a wrong `Allow` header fails with a message that prints only the
  status code.
- `internal/engine/wireguard_integration_linux_test.go:91`: `_ = json.Unmarshal(got.Body.Bytes(), &view)`; a
  decode failure shows up as "peers []".
- `internal/render/nft_integration_linux_test.go:458`: one message for three different failures (command error,
  missing uplink rule, missing segment rule); the second `Contains` (`udp dport 51821 accept`) is satisfied by
  any rule for that port, scoped or not.

## 2. Inventory and verdicts

Obligations: O1 setup, O2 stand-ins, O3 same every run, O4 same everywhere, O5 isolation, O6 cleanup,
O7 own logic, O8 failure message.

| Item | Verdict |
|---|---|
| `cmd/andaru/main_test.go` `TestConfigWireGuard` | Pure function calls on fixed strings; map order irrelevant (each entry independent). All hold. |
| `cmd/andaru/wgstatus_test.go` `TestWriteWireGuardStatus` | O1 holds: paths built from `t.TempDir()`, `run` returns a fixed two-line dump; the symlink is dangling but `Lstat` sees a symlink, which is the case named. O2: `run` replaces `wg`; format matches the parser's 5/9 fields. O3 holds (`time.Now()` is passed but the handshake is 0, so no time dependence). O4: candidate 8. O5/O6: only `t.TempDir()`. O7 holds; mode `0600` comes from `CreateTemp`, umask-independent. O8: candidate 11. |
| `internal/generation/wgstatus_test.go` `TestParseWireGuardDump` | Fixed clock `1_800_000_000`; expected JSON checked by hand against the parser (online 100 s vs 1000 s, `(none)` handling, peer-before-interface). All hold. |
| `internal/generation/wireguard_test.go` `TestWireGuardKeyPaths` | Regex table; verified each row against `wireguardKey`/`ownPath`/`modeFor`. All hold. |
| … `TestWireGuardKeysPlacedForNetworkd` | O1 holds: traced `changedWireGuard`/`settle` for each step; delete counts (1, 0, 1, 1) follow. Mode asserts are umask-independent (`tmp.Chmod`). Chown count 2 is correct because `b.live` writes files directly. O2: candidates 4 and 6; the `Chown` stand-in only records, so real ownership is never applied (by design of the bench). O3: uses the bench's 2 s waits and 5 ms poll like existing tests; no new timing. O5/O6: temp dirs only; second bench independent. O8 fine. |
| … `TestWireGuardGroupFromNetworkdRuntime` | O1/O4: candidate 7. O7: precedence `/etc/group` over `/usr/lib/group` asserted correctly. O6 temp only. |
| … `TestTeardownRemovesWireGuard` | O1 holds: no `b.live`, activation from nothing, then teardown; `networkctl delete wg0` comes from `settle`'s "only in from" loop. O2: candidate 6 (activation verified against the fake). Others hold. |
| `withWireGuard` fixture | Matches the renderer's file names and the `wireguardKey` regex. Content is not what networkd would accept as keys (`KEY\n`), irrelevant to the fake: see candidate 6. |
| `internal/config/wireguard_test.go` helpers (`wgFixture`, `wgIface`, `wgPeer`, `merge`, `wgCreate`, `wgReplace`, `cloneSecrets`, `slicesIndex`) | Logic correct. `cloneSecrets` copies entry maps one level, enough for value-typed entries. `slicesIndex` returns -1 and the caller indexes with it unguarded (panic rather than message). |
| … `TestWireGuardCanonicalForm` | Holds; expectations checked against canonicalisation (peer order by ID, masked prefix, lower-case v6). |
| … `TestWireGuardValidation` | O1: `refusedAt` passes when any field error has the path; rows `no private key` and `unknown field` expect the object path `p`, which any object-level schema error satisfies. Rows are otherwise single-field edits of a valid base, so I judge them sound. Subtests independent (fresh fixture each). |
| … `TestWireGuardKeysAndSecrets` | Sequential story on one state; each step's precondition traced (rotation before `own key`, version strings read from state). O5: candidate 10. O8: candidate 11. |
| … `TestWireGuardReferences` | O1: candidate 1. O5: candidate 10. |
| … `TestWireGuardUnresolvedApply` | Holds; hand-built declarations, no shared state. |
| … `TestWireGuardSameRealization` | O7 checked: every `strings.Replace` target occurs in its source string (a miss would make a "same" row pass vacuously); the `"version":"3","updatedAt":"x"` target is unique to the peer's reference. Holds. |
| … `TestKeptRecoveryKeepsWireGuard` | Holds; substring asserts depend on JSON key order of the produced document, which is struct-ordered. |
| … `TestWireGuardReviewRegressions` | Holds apart from discarded errors (candidate 11). The two refused `prepareChanges` calls reuse `&s` and version `"10"`; neither writes a secret, so the second sees the same state. |
| `internal/engine/wireguard_api_test.go` `TestWireGuardKeypair` | `wireguardAPI{}` with nil store: the keypair route touches none. Requests with a body are built without `rootRequest`; the handler under test does no authorisation itself. Holds. |
| … `TestFormatClientEndpoint` | Table only. Holds. |
| `internal/engine/wireguard_integration_linux_test.go` `TestWireGuardRoutes` | O1 holds (real store and audit log in a private temp dir). O2: candidate 9. O3 holds: the stand-in fixes the clock at `1_800_000_100`, and the handler copies `Online` rather than recomputing it. The leak check's `A \|\| B && !C` parses as intended. O4: requires root by design (`requireRoot` fails, not skips). O6: store and audit closed in cleanup; temp dir. O8: candidate 11. |
| `internal/engine/config_integration_linux_test.go` (two map rows) | Path count and methods; holds. |
| `internal/engine/system_api_test.go` `TestStatusRoutesNeedStatusRead` | New exemption mirrors the ACME one; `seen` unaffected. Holds. |
| `internal/render/render_test.go` `fixture`, `golden` | Added secrets are valid 32-byte base64 keys. `owner=` is printed only when set, so existing goldens are unchanged. Holds. |
| `internal/render/testdata/wireguard.{json,links.json,golden}` | Picked up by the `*.links.json` globs (golden, store tests). Golden holds the test keys in clear by design of `golden()` (`f.Real()`). Not re-derived by hand: see Not checked. |
| `internal/render/wireguard_test.go` (three tests) | Each renders a fresh fixture; no shared state. `TestWireGuardFindings` "own interface" uses `observed{Kind: "wireguard"}`, the kind real `ip` reports. Holds. |
| `internal/render/nft_integration_linux_test.go` `TestWireGuardFilterLoads` | O4: candidate 2. O6: `newLab` registers namespace deletion in cleanup. O8: candidate 11. |
| `internal/render/tools_integration_linux_test.go` `privateNetworkd` script | New `for key in …` line: POSIX; with no key files the globs stay literal and `[ -e ]` is false, and `set -e` does not fire inside an AND-OR list, so fixtures without WireGuard are unaffected. Keys are first installed `0644` and then tightened, inside the private mount namespace only. Holds. |
| … `TestNetworkdAcceptsRenderedFiles` | Now writes `f.Real()` (real test keys, `0644`) into `workDir`. O1/O7: candidate 3. O4: lab proof, excluded from CI by the `-test.run` list (pre-existing choice), so the change is unverified by any gate. |
| `web/src/App.test.tsx`, `RoutesScreen.test.tsx` | One label and one list route added. Without the added route the prefix matcher would answer 404 for `/api/v1/config/vpn/wireguard`; with it the screen gets an empty list. Holds. |
| `web/src/qr.test.ts` | Checked the test's own decoder against ISO 18004 conventions: both format-info copies, the `0x5412` mask, level-L bits `01`, the eight mask formulas, the zigzag with the column-6 skip, function-module test for version 1, MSB-first bits, 8-bit count. Correct. Capacities used (17 bytes at version 1, 858 at version 20, 900 too long) are right. Pure and deterministic. Title of the "versions 1 through 20" test overstates: eight lengths, not twenty versions. |
| `web/src/screens/WireGuardScreen.test.tsx` | O2: candidate 5; keypair stand-in returns strings that are not base64 (underscores), which a real server would refuse as `publicKey` in the PUT. O3: no timers or clock in the screen (`setInterval`, `Date.now` absent); status text asserted comes from flags. O5: `fetchRoutes` uses `vi.stubGlobal`, which `vi.restoreAllMocks()`/`restoreMocks` do not undo; every test here re-stubs, as elsewhere in the suite. O6: RTL `cleanup` in `setup.ts`. |

## 3. Outside my lens

- No test covers the `wgStatusVerb` wiring in `cmd/andaru/realize.go` or the engine-to-helper round trip (coverage).
- `TestWireGuardRoutes` leak check ignores the third key (`wgTestKey(3)`, `WG1_KEY`) (coverage).
- QR tests never verify error-correction codewords, and only version 1 is decoded (coverage).
- `settle` only logs a failed `networkctl delete` of a changed WireGuard device and carries on to `reload` (correctness lens).
- Web test never exercises the config download or clipboard paths (coverage).

## 4. Not checked

- `internal/render/testdata/wireguard.golden` and `wireguard.json` (527 lines) were not re-derived line by line; only that the unit tests using them pass.
- No `integration`-tagged test was run; nothing was run under a non-root user, another umask, `-race`, or arm64.
- Vitest was not run (no `web/node_modules`); web verdicts are from reading.
- systemd's exact log wording (candidate 3) and networkd's reload behaviour (candidate 4) were not verified against a real networkd.
- `web/src/test/render.tsx` and the full `WireGuardScreen.tsx` were only searched, not read end to end.
