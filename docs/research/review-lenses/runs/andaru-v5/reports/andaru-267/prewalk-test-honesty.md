> Pre-walk by a quick scout. Not complete, possibly wrong, and no limit on where the reviewer looks.

Checkout: `/tmp/claude-0/-root-git-leveret/4181ce68-c09e-4c36-8160-aa6101022445/scratchpad/andaru-267` (diff `base pr`). Spec body not read (task limits reads to brief and lens).

1. `internal/engine/upnp_api.go:56` `clearMappings`, 409 branch: `upnp_api_test.go:46` asserts 409 and no extra clear call, but the cause of 409 is not pinned by name. Also comment says "it is audited"; no test asserts an audit record. Defect: clear runs unaudited or 409 fires for another reason.
2. `internal/engine/upnp_api.go:87` `runtime` (status when miniupnpd is down or running): no status-read test seen in `upnp_api_test.go`. Defect: status route returns wrong state unnoticed.
3. `internal/engine/security.go` (+4) and `internal/engine/socket_linux.go` (+3), route scope for UPnP routes: `system_api_test.go:67` `TestStatusRoutesNeedStatusRead` was edited (+4/-2); check whether it covers UPnP paths. Defect: UPnP clear reachable with the wrong scope.
4. `internal/engine/api.go` (+5) route registration: `upnp_api_test.go` calls the handler directly, which bypasses mux registration. Defect: route not mounted, or mounted at wrong path, with tests green.
5. `cmd/andaru/upnpstatus.go:15` `upnpStatusVerb` and `:33` `upnpClearVerb`: `upnpstatus_test.go:14` covers only `writeUPnPStatus`. Defect: exit codes or stderr on the verb paths ship unnoticed.
6. `cmd/andaru/realize.go:191-193` verb dispatch: `main_test.go` (+1) and `help_test.go` only; check the new verbs are pinned. Defect: verb mis-dispatched.
7. `internal/generation/upnp.go:225` `ClearUPnP`: `upnp_test.go:164-173` asserts error on stopped miniupnpd and last command; the success path pins the restart command string only. Defect: clear that restarts the wrong unit still passes if the string matches a stub.
8. `internal/generation/upnp.go:23` `Realizer.upnp` and `:49` `bootUPnP`: `realize_test.go` (+10), `upnp_test.go:22`, `:75`. `boot.go:228` calls `bootUPnP`; no test seen that pins the "queued behind the boot that placed its file" ordering. Defect: miniupnpd starts before its file is placed.
9. `internal/generation/upnp.go:97` `ParseUPnPMappings` and `:183` `upnpDescriptions`: `upnp_test.go:118` and `:130`. One escape input only (`\xc3\xa9`, `\x00\xff`). Defect: other handle or description shapes mis-mapped.
10. `internal/generation/upnp.go:204` `unescapeUserdata`: only the one case at `upnp_test.go:130`. Defect: a multi-byte or escape-at-end string decoded wrong.
11. `internal/render/upnp.go:91` `upnp()` (the rule generator, 283 lines new): `upnp_test.go` (94 lines, 5 tests) and `testdata/upnp.golden`. Golden compares text, so a broken condition that renders the same golden is not caught. Check each branch in `upnp()` has its own assertion.
12. `internal/render/upnp.go:183` `upnpTaken`: external spans taken by static port forwards. No test name matches directly; nearest is `upnp_test.go:76` `TestUPnPRuleTakingEveryPort`. Defect: a mapping that collides with a static forward is offered and shadows it.
13. `internal/render/upnp.go:259` `upnpPublicAddress` and `:273` `publicIPv4`: `upnp_test.go:64`. Duplicate of `internal/config/upnp.go:155` `publicIPv4`; no test asserts the two copies agree. Defect: config accepts an address render then refuses (or the reverse) and both tests stay green.
14. `internal/config/upnp.go:110` external-address check (`ParseAddr` error vs `publicIPv4` false): `upnp_test.go:103`, `:114`, `:122`. Check each of the two conditions has a case that fails only on that condition.
15. `internal/config/upnp.go:82` `ownAddresses` plus `ContainsFunc` on the uplink: `upnp_test.go:73`, `:103`. Defect: an uplink with a public address plus a private one accepted or rejected by the wrong branch.
16. `internal/config/changes.go` (+19), `schema.go` (+8), `sqlite.go` (+11): change detection and persistence for UPnP settings. Only `canonical.go` gets a test (`upnp_test.go:27`). Defect: an edit to UPnP settings does not trigger realize, or is not persisted.
17. `internal/config/schema.json` (+141) and `internal/engine/openapi.json` (+399): no test seen that checks the schema against the Go struct or the handler. Defect: schema or API doc drifts from the code.
18. `internal/audit/model.go` (+6), `sqlite.go` (+7), `migrate_v2_test.go` (+25): new audit action for clear. `TestCertificateActionTargets` is the only pattern nearby. Defect: the clear action is not accepted or not recorded after migration.
19. `internal/render/render_test.go:158`-region and the one-line edit to an existing assertion (`render_test.go`, +2/-2 region). Check the edited assertion was not weakened. Defect: an existing render guarantee is loosened.
20. `internal/render/nft.go` (+11) and `packaging/miniupnpd/upnp.nft` (+23): the shipped table file is loaded only in `upnp_integration_linux_test.go:15` and `scripts/ci/root-tests.sh:22`. Unit tests see only rendered text. Defect: the shipped file and the renderer disagree and unit tests pass.
21. `internal/render/upnp_integration_linux_test.go` (91 lines): check whether it `Skip`s when `ANDARU_TEST_UPNP_NFT` is unset. `scripts/ci/root-tests.sh:22` sets it. Defect: the only nft-load check silently skips in CI and passes.
22. `internal/render/testdata/upnp.golden` (182), `upnp.json` (336), `upnp.links.json` (12): fixtures, regenerated output. Defect: golden updated to match new wrong output.
23. `cmd/andaru/main_test.go` (+1) and `.github/workflows/ci.yml` (+2): CI wiring for the new tests. Confirm the new root tests actually run in CI.
24. `packaging/systemd/andaru-upnp.service` (+20), `system-preset/10-andaru.preset` (+2), `tmpfiles.d/andaru.conf` (+2): no test seen. Defect: unit not enabled on boot, or state dir missing at start.
25. `image/Containerfile` (+5) installs miniupnpd: no test seen. Defect: image lacks the binary and the realizer still reports success.
26. `internal/host/realizer_linux.go` (+3) and `internal/generation/store.go` (+2): no direct test seen for the new facts. Defect: wrong fact read, UPnP never starts.
27. `internal/config/model.go` (+1), `internal/render/model.go` (+1), `internal/render/render.go` (+1): wiring only; checked via `TestUPnPCanonicalForm` and render golden.
28. `web/src/upnpEdit.ts` (144 lines): no test file for it in the diff. `web/src/screens/UpnpScreen.test.tsx` (192) may cover it indirectly. Defect: edit-form validation or payload shape ships unpinned.
29. `web/src/screens/UpnpScreen.tsx` (470): clear confirm, disabled states, error display. Check each has an assertion in `UpnpScreen.test.tsx` that fails when the behaviour is removed. Defect: clear button fires without confirm or stays enabled when miniupnpd is stopped.
30. `web/src/api.ts` (+25): client calls for status and clear. Test may mock `api.ts` entirely, so the request path and method are unpinned. Defect: wrong method or URL, test green.
31. `web/src/Shell.tsx` (+4): nav entry. No test seen. Defect: screen unreachable.
32. `web/src/types.ts` (+37): types only; no runtime. Skip unless the test mocks rely on them.
33. `docs/dev/core-api.md` (+16) and `docs/superpowers/specs/2026-11-28-upnp-natpmp-design.md` (+163): docs; not in lens scope. Noted because they state the benefit (clients get mappings without manual forwards); only the integration test would show that, and it is root-only.
34. Benefit with no direct test: "a UPnP client gets a working mapping end to end". Only `upnp_integration_linux_test.go:15` touches it, and it runs in a namespace. Defect: mappings never reach the firewall and every unit test stays green.
35. Benefit with no direct test: "clear drops mappings without touching the firewall table". Only `ClearUPnP` restart string is pinned (item 7). Defect: clear flushes or reloads the wrong table.
36. `internal/engine/upnp_api_test.go:55`: GET on clear route asserts 405 and the `Allow` header. Fine on its own; the 409 check at line 46 needs its own cause (item 1).
37. `internal/engine/config_api.go` (+/-2) and `internal/engine/system_api_test.go` (+4/-2): existing tests changed in the same diff. Check the edited lines still assert the old behaviour, not a new expectation copied from the code.

Likely defect, one line: `publicIPv4` exists twice (`internal/config/upnp.go:155` and `internal/render/upnp.go:273`) with no test pinning them together, so they can drift apart.
