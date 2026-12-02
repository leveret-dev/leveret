> Pre-walk by a quick scout. Not complete, possibly wrong, and no limit on where the reviewer looks.

Checkout: `/tmp/claude-0/-root-git-leveret/4181ce68-c09e-4c36-8160-aa6101022445/scratchpad/andaru-263` (diff `base pr`). Read only the lens sections, the diff stat, and test-name/keyword greps across test files on branch `pr`.

Most relevant first:

1. `internal/generation/wgstatus.go` `WireGuardOnline` (180s) and `online := handshake > 0 && now.Sub(...) <= WireGuardOnline`. Only `internal/generation/wgstatus_test.go` `TestParseWireGuardDump` touches it: handshakes 100s old (online) and about 1000s old or 0 (offline). No case at the boundary (180s, 181s) and none pins the constant. A threshold change to anything between about 100s and 1000s, or `<=` flipped to `<`, passes unnoticed. Defect that ships: peers shown connected or gone at the wrong time. Grep `WireGuardOnline` finds no test reference.

2. `internal/generation/wgstatus.go` `ParseWireGuardDump`, 9-field branch: `status.Interfaces[last].Ifname != f[0]` error ("a peer before its interface"). Tested only for the first-line case (`last < 0`). No dump where a peer line names a different interface than the preceding header. Removing the mismatch check misattributes peers silently. Low real-world likelihood, since `wg` emits in order.

3. `internal/engine/security.go` new `buildEngineRoutes` entries: `VPNControl` on `POST /api/v1/vpn/wireguard/keypair` and `POST .../peers/{peerId}/config`, `ConfigurationWrite` on config POST/PUT/DELETE, `ConfigurationRead` on GETs. `VPNControl` appears in no test file on this branch. `system_api_test.go:77` pins only the status route to `VPNRead`. `config_integration_linux_test.go:174-175` checks method sets per path, not capabilities. Defect that ships: a key-generating or config-exporting POST gated by a weaker capability (or swapped with a write capability), so a read-only role could mint keys or peer configs with no test red.

4. `internal/render/wireguard.go` `wireguardListeners` and `filterChains` input rule: `wireguard.golden` pins the exact nft lines (`iifname @uplinks udp dport 51820 accept`, `iifname { "ens19" } udp dport 51821 accept`, no line for wg2 with `allowListenPort: false`). Golden is equality, so breaking these reds. Weak spot: `internal/render/nft_integration_linux_test.go` `TestWireGuardFilterLoads` asserts the substring `udp dport 51821 accept`, which also matches an uplinks-scoped rule. Scope is pinned only by the golden, so a loaded-ruleset test alone would not catch a scope swap. Note for the test-soundness reviewer as well.

5. `internal/config/wireguard.go` `validEndpoint` / `validEndpointHost` / `wireguardKey`: many branches (zone ID `%eth0`, 4in6, leading zero port `0080`, bracket/IPv4 mismatch, label length 63/64, whitespace and Cf format chars, non-canonical base64). `TestWireGuardValidation` (`internal/config/wireguard_test.go:96-135`) is a table with an `endpoint` subtest loop. Not checked case by case. Reviewer should confirm each branch has a row.

6. `internal/config/wireguard.go` `WireGuardPublicKey` zero-key rejection (`ContainsFunc(b != 0)`) and `wireguardKey` exact-spelling check. Table rows `zero key`, `not base64` (`wireguard_test.go:225-226`) exist. Non-canonical spelling (valid base64 of 32 bytes with different trailing bits) is not a listed row. Verify.

7. `internal/config/wireguard.go` `prepareWireGuard` error `"A private key is required."` on create with `{}`/absent key (`wireguard_test.go:117` "no private key"). Confirm it asserts the message or path, not only that some error occurs.

8. `internal/render/wireguard.go` route dedupe (`static` check skipping peer `Route` for same destination) and `RouteAllowedIPs == nil || *` branch. Both covered by `wireguard.golden` (10.50.0.0/16 appears once; 10.70 absent for `routeAllowedIps: false`). Listed for completeness; likely pinned.

9. `cmd/andaru/wgstatus.go` `writeWireGuardStatus` online/offline output: `cmd/andaru/wgstatus_test.go` asserts PublicKey, mode 0600, rejected paths, symlink. It does not assert the `Online` field. Gap is small: the CLI prints whatever the generation layer computed, so this is a pass-through.

10. `web/src/screens/WireGuardScreen.tsx` online badge: `WireGuardScreen.test.tsx:71` renders "live peer status" from mocked API data. The mock supplies `online` directly, so the screen test cannot catch the backend threshold. Pair with item 1.

Closing row, gaps with no defect I can name yet: `internal/generation/realize.go` `wireguardOwner` (`wg0`..`wg99` extraction) is covered by `TestWireGuardKeyPaths` (wg100, `-x`, `.psk` shapes), so not listed. `internal/engine/api.go` routing for `wireguardStatusPath` / `wireguardAPIPrefix` is exercised by `TestWireGuardRoutes` status call (`wireguard_integration_linux_test.go:164`), Linux-only; not checked whether a non-Linux build leaves the dispatch unpinned.

Not checked, time-limited: `internal/config/wireguard.go` `canonicalizeWireGuard` sort orders and `checkWireGuardKeys` `derive` false branch (pinned by `TestWireGuardKeysAndSecrets` per name only); `web/src/qr.ts` (own test file, 5 `it` blocks, not inventoried).
