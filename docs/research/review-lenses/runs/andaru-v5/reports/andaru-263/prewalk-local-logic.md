> Pre-walk by a quick scout. Not complete, possibly wrong, and no limit on where the reviewer looks.

Paths are relative to the checkout `scratchpad/andaru-263` (branch `pr`). Most relevant first.

1. `internal/generation/wgstatus.go`, `ParseWireGuardDump`: parses `wg show all dump` by field count (5 = interface, 9 = peer). Check the field indexes, the `bad` error on handshake/rx/tx parse failure, the `(none)` mapping, and the online boundary `now.Sub(...) <= WireGuardOnline` at exactly the limit. Check the empty-input and no-peer cases.
2. `internal/engine/wireguard_api.go`, `formatClientEndpoint`: many branches (empty raw, length 261 cap, bracketed `[v6]:port`, bare `[v6]` without port, bare IPv6 with two colons, single-colon host:port, port 0/65535/leading zeros, zone and 4in6 rejection). Compare against `validEndpoint` in `internal/config/wireguard.go`: the two must accept the same set.
3. `internal/config/wireguard.go`, `validEndpoint` and `validEndpointHost`: bracket rules (`bracketed == a.Is6()`), the 253/63 length limits, the trailing-dot rule, and the control and Cf character rejection. Compare with the 261-byte cap in `formatClientEndpoint`.
4. `internal/config/wireguard.go`, `wireguardKey`: base64 round-trip check, length 32. Check that the re-encode comparison rejects non-canonical padding and that an empty string is rejected.
5. `internal/generation/realize.go`, `changedWireGuard` (and its caller near line 775, `recreateWG := r.changedWireGuard(next, restored)`): length compare, per-path compare with `bytes.Equal`, the `from`-only and `to`-only device cases (devices present only in `from` are never returned), and the sort.
6. `internal/generation/realize.go`, `wireguardOwner`: prefix/suffix parsing. `.psk` uses `strings.IndexByte(rest, '-')`, so names with a dash or a missing dash are the boundary to test. The `wg` prefix check does not enforce `wg0..wg99`, though the comment says so.
7. `internal/generation/realize.go`, `networkGroup`: fallback order (`networkGID` hook, `/run/systemd/netif` gid, `/etc/group`, `/usr/lib/group`). Check `Gid != 0` (a root-owned dir falls through), the `SplitSeq` line parsing, and the missing-group error.
8. `internal/generation/realize.go`, `settle` (old signature at the removed `settle(ctx, from, to []placed)`, new one takes `recreateWG []string`): the old function was rewritten. Compare the behavior for an empty `recreateWG` with the old one.
9. `internal/generation/store.go`, `writeAtomic` / `writeAtomicOwned`: deferred cleanup keyed on the named `err`. Check that a failure in `chown`, `Sync`, `Close` or `Rename` cleans up the temp file and does not double-close, and that `syncDir` runs only after a successful rename.
10. `internal/config/wireguard.go`, `canonicalizeWireGuard`: `AllowListenSegments` nil and sort handling, `MTU == 0` default, `ParsePrefix` fallthrough (an unparseable address stays as-is), `Masked()` changing `AllowedIPs` (a host-bit input is silently rewritten), and `slices.SortFunc` on peers (not stable, so duplicate IDs can reorder).
11. `internal/config/wireguard.go`, `prepareWireGuard(value, old, create)`: the `old` argument may be nil, absent or of another type. Check how the secret keys are reused or regenerated on update.
12. `internal/config/wireguard.go`, `checkWireGuardKeys` and `checkAllWireGuardKeys` (the `derive` flag, `changed` map): key checks on create versus update, and on keys whose secret is missing.
13. `internal/config/wireguard.go`, `validateWireGuard` (about 120 lines): every bound (ifname `wgN`, listen port 1..65535, MTU range, address prefix length, peer counts). Check off-by-one at each limit.
14. `internal/config/changes.go` (+53/-) and `internal/config/lan_closure.go` (+42/-): changed behavior of existing functions. Compare old and new over the same inputs (the diff is not shown in full here).
15. `internal/config/history.go` (+41, new code) and `internal/config/sqlite.go` (+11): the new reads and writes of WireGuard rows. Check for lost updates within one operation.
16. `internal/config/wireguard.go`, `WireGuardInterfaces` and `WireGuardPresharedKey` (on `*Store`): empty result versus nil, a missing peer ID, and the `(result, err)` named-return shape.
17. `internal/render/wireguard.go`, `wireguards()` and `taken(name)`: an enabled interface is dropped when a non-wireguard link owns the name. Check the `l.Kind` comparison and the case where the same ifname appears twice.
18. `internal/render/wireguard.go`, `wireguard()` (around line 1843), `secretFile`, and `wireguardListeners()`: nested loops over peers and listen segments. Check the empty-list case, duplicate listen ports, and the sort or dedup of the listeners list.
19. `internal/render/nft.go` (+12) and `internal/render/render.go` (+1): the new nft rules for WireGuard listen ports, as used by `wireguardListeners()`. Check the port-list join and the empty case.
20. `internal/render/testdata/wireguard.golden`, `wireguard.json`, `wireguard.links.json`: fixtures. Check that the golden matches what `renderer.wireguard()` would emit for `wireguard.json` (values that the render code computes, such as the ordering and the `Masked()` forms).
21. `cmd/andaru/wgstatus.go`, `wgStatusVerb` and `writeWireGuardStatus`: the exit code for each error path, and the output file written when `run` fails. `run` is the injected function, so check that a nil or error return is handled.
22. `internal/generation/wgstatus.go`, `ReadWireGuardStatus`: the `run` callback error path and whether a partial dump is still parsed.
23. `internal/engine/wireguard_api.go`, `keypair` and `newWireGuardKey`: an `ecdh` key generation error path, and the encoding of the public key (must be base64, 32 bytes). Compare with `WireGuardPublicKey` in `internal/config/wireguard.go`.
24. `internal/engine/wireguard_api.go`, `peerConfig` (around line 1213): the generated client config. Check the optional `Endpoint` branch, the `ListenPort` default, and the `AllowedIPs` join.
25. `internal/engine/wireguard_api.go`, `statusView` and `runtime`: the nil-status and error paths, plus the mapping from `generation.WireGuardStatus` to the API shape.
26. `internal/engine/wireguard_api.go`, `decodeBody` (shared, may be reused by the existing handlers): the body-size and unknown-field behavior. Check whether it changes existing callers.
27. `internal/engine/system_api_test.go` (+9/-): an existing test whose expectations changed. Check that the change is needed and asserts the same behavior.
28. `web/src/qr.ts`, `encodeQr` (around line 2336): version selection. `countBits` is 8 for versions 1..9 and 16 above, and the loop stops at `neededBits <= capacityBits`. Check the boundary at exactly full capacity, and the `version === 0` throw.
29. `web/src/qr.ts`, `formatBits`, `maskBit`, `penaltyScore`: mask formulas, the BCH format bits, the rule-3 1:1:3:1:1 patterns with 4 light modules on each side (patA and patB), and the rule-4 `k` term. Compare with ISO/IEC 18004 and check `size - 1` loop bounds.
30. `web/src/qr.ts`, `drawFunctionPatterns` (around line 2274) and `versionBits`: alignment-pattern positions and the version-information placement for versions 7 and above. Check which versions reach the version-bit code.
31. `web/src/qr.ts`, `qrSvgPath` (around line 2453): `quietZone` default and `viewBoxSize`. Check that the path coordinates use the same size.
32. `web/src/qr.test.ts` (+146): check whether the tests cover the boundary versions (1, 9, 10, the largest version, and "too long" input) or only short strings.
33. `web/src/screens/WireGuardScreen.tsx`, `nextIfname` (around line 2678): returns `wg0` after `wg99` is used, which can collide with a saved interface. `nextListenPort` (line 2687) returns the fallback 51820 on exhaustion, also a possible collision.
34. `web/src/screens/WireGuardScreen.tsx`, `parseList` (line 2671), `shortKey` (line 2756, boundary at length 16), and `buildSecretWrite` (line 2706, empty-string and `Record<string, never>` return).
35. `web/src/screens/WireGuardScreen.tsx`, `interfaceToWrite` and `peerToWrite` (lines 2717 and 2734): round trip of optional fields (`undefined` versus empty string versus empty array), and the `allowListenPort` default.
36. `web/src/screens/WireGuardScreen.tsx`, `PeerExportModal` `handleDownload` (around line 3886): filename and blob handling.
37. `web/src/api.ts` (+70/-): changed request and response mapping. Check that the existing `api.ts` helpers still treat the shared status codes the same way.
38. `web/src/screens/RoutesScreen.tsx`, `RouteModal` `handleTargetKindChange` (line 2544): switching target kind must clear the fields of the other kind. Check state that carries across kind changes.
39. `web/src/types.ts` (+98) and `internal/config/schema.json` (+379): the TypeScript and JSON schema bounds (min, max, enum, required) versus the Go checks in `validateWireGuard`. Check that they agree at each boundary.
40. `internal/engine/openapi.json` (+9/-) and `internal/config/views.go` (+29/-): changed response shape versus the handler. Check `views.go` for the new WireGuard view.

Likely defects seen in passing (not verified):
- `nextListenPort` and `nextIfname` in `web/src/screens/WireGuardScreen.tsx` fall back to values that can already be in use when the search space is exhausted (51820 and `wg0`). Reachable only in extreme cases, but a silent collision.
- `changedWireGuard` in `internal/generation/realize.go` ignores devices that exist only in `from`. Check whether deletion is handled by another path.
