> Pre-walk by a quick scout. Not complete, possibly wrong, and no limit on where the reviewer looks.

Checkout: `/tmp/claude-0/-root-git-leveret/4181ce68-c09e-4c36-8160-aa6101022445/scratchpad/andaru-267`, diff `base pr`.

1. `internal/generation/upnp.go:23-46` `upnp()`: reads `r.active` (is-active) then decides restart; the decision and the restart are not atomic against `ClearUPnP`, boot, or a concurrent apply. Restart is `--no-block`, so a later step may assume the restart happened.
2. `internal/generation/upnp.go:224-233` `ClearUPnP()`: is-active check then synchronous `systemctl restart`. Takes no generations lock (comment in `cmd/andaru/upnpstatus.go:32`). Runs while `settle()` may queue its own restart of the same unit.
3. `internal/generation/upnp.go:74-93` `ReadUPnPStatus()`: two separate `nft` listings (JSON, then `--debug=netlink`) with no snapshot. Table can be destroyed and recreated between them (`ExecStopPost` / `ExecStartPre`), so rules and descriptions may not match by handle.
4. `packaging/systemd/andaru-upnp.service`: `Restart=always`, `RestartSec=5s`, `StartLimitIntervalSec=0`, `ExecStopPost=nft destroy table inet miniupnpd`, `ExecStartPre=nft -f upnp.nft`. Interacts with `systemctl restart` from clear, apply and boot. Check stop/start ordering and whether ExecStopPost runs on a crash-restart loop.
5. `internal/generation/boot.go:225-228` `bootUPnP()`: `start --no-block` queued behind boot. Overlaps with a settle restart or a clear. Comment in `upnp.go:19-22` says a new start "merges into" a queued start.
6. `internal/generation/realize.go:459-462` `settle()`: `upnp()` now runs between `ipsec` and `addons`, inside the generations lock. Error return stops later daemons. Check the partial-failure state.
7. `cmd/andaru/realize.go:135-170`: `upnp-status` and `upnp-ctl` added to the factory-reset block list and to the no-lock path (comment at ~line 187 says "outside the generations lock"). Check reset overlap with clear and status.
8. `cmd/andaru/realize.go:91-94, 186-191`: verb table and dispatch for `upnp-status` (file arg) and `upnp-ctl` (no lock). Compare with the locked verbs.
9. `cmd/andaru/wgstatus.go:52-80` `writeStatusFile()` (reused via `cmd/andaru/upnpstatus.go:29`): `CreateTemp` in stateDir then rename over outPath. Engine created outPath earlier.
10. `internal/engine/upnp_api.go:87-112` `runtime()`: creates temp file, `defer os.Remove(path)`, 40s timeout. If the timeout fires, the realize child may still rename into a removed path, leaving a file behind or a torn read. Check `readFileNoFollow` against a concurrent writer.
11. `internal/engine/upnp_api.go:56-84` `clearMappings()`: `runtime()` ServiceActive check, then audit begin, then `a.clear`. Check-then-act gap: service can stop between check and clear.
12. `internal/engine/upnp_api.go:74-82`: `ctx` derives from `r.Context()`. A client disconnect cancels the restart mid-flight; `finish(ResultFailure)` may be recorded for a restart that happened.
13. `internal/engine/runner_linux.go:69-77` `systemdRunner.Realize()`: each call gets a transient unit named by `UnixNano`, so status and clear calls run in parallel with each other and with the timers. Check that parallel `upnp-status` plus `upnp-ctl` cannot collide.
14. `internal/engine/socket_linux.go:319-321`: wiring of `status` and `clear` to `runner.Realize`. Confirm no shared mutex with config apply.
15. `internal/engine/api.go:200-201` routing: UPnP paths intercepted before other handlers. Check nothing else serialises config PUT against clear.
16. `internal/config/changes.go` and `internal/config/sqlite.go` (diffs): `PUT /api/v1/config/upnp` uses an If-Match version. Check the compare-and-set is in the same transaction as the write, and that it covers an apply running at the same time.
17. `internal/config/upnp.go:60-90` validation: reads `d.Segments` and `ownAddresses` from a snapshot. Check the snapshot is taken in the same transaction as the version read.
18. `internal/render/upnp.go` (283 lines) and `internal/generation/store.go:105-108` (`path == upnpConf` added to `allowed()`): config file under `/run/andaru-upnp` is written by apply and read by miniupnpd at restart. Check whether the write is atomic (temp plus rename) and whether it can land between the restart decision and the restart.
19. `internal/host/realizer_linux.go` (diff, comment near line 54): `competingFilters` note says nftables.service starts with `flush ruleset`. Miniupnpd's table lives in that ruleset, so boot ordering against `andaru-upnp.service` matters. Check the unit's `After=` list, which names only `andaru-network-boot.service` and `systemd-networkd.service`.
20. `internal/generation/ownership.go:101` and `internal/render/nft.go:326`: `delete table inet andaru` plus recreate, as bystander work in the same apply. Confirm it never touches `inet miniupnpd`.
21. `packaging/miniupnpd/upnp.nft:7` `delete table inet miniupnpd`: run from `ExecStartPre`. Check the race with a concurrent status `nft list` on the same table.
22. `packaging/tmpfiles.d/andaru.conf` (diff) and `packaging/systemd/andaru-upnp.service` `ConditionPathExists=/run/andaru-upnp/miniupnpd.conf`: directory and file creation order at boot.
23. `image/files/usr/lib/systemd/system-preset/10-andaru.preset` (2-line diff): check whether it enables the unit despite no `[Install]`, which would start it outside `realize`.
24. `internal/generation/services.go:59-62` `active()`: shared helper used by `upnp()`. Check callers rely on the same is-active semantics.
25. `internal/generation/services.go` (other daemon restarts in `settle()`): bystander restarts of other units in the same apply. Check they cannot be sequenced around miniupnpd in a way that drops its table.
26. `internal/generation/upnp_test.go` (175 lines) and `internal/generation/realize_test.go` (diff): run a fake `run` func with recorded calls. Check whether any test forces the overlap of restart, clear, or boot start, or only asserts the sequence of calls (obligation 7).
27. `internal/engine/upnp_api_test.go` (67 lines): check for a test of clear racing status or a client disconnect.
28. `internal/render/upnp_integration_linux_test.go` (91 lines): real nft against the kernel. Shares the `miniupnpd` table name with any other root test. No `t.Parallel` found in render, generation or engine packages, so check `scripts/ci/root-tests.sh` (diff) for parallel execution.
29. `scripts/ci/root-tests.sh` (6-line diff) and `.github/workflows/ci.yml` (2-line diff): concurrency or parallelism of root tests that touch the same nft namespace and `/run/andaru-upnp`.
30. `internal/engine/config_integration_linux_test.go` (1-line diff): shares the engine test harness with the new UPnP wiring. Check for shared state.
31. `web/src/screens/UpnpScreen.tsx:144-148` `submit()`: `busy` is React state, read through the closure. Two fast submits before re-render can both pass `if (!canWrite || busy)`. Use a ref or check `saveUpnp` in-flight.
32. `web/src/screens/UpnpScreen.tsx:85-96`: render-phase `setSeen` / `setDraft` / `setSavedOverride` guarded by `busy` and `readSeq`. A read started before a save and resolved after can overwrite the saved draft. Check `readSeq` ordering.
33. `web/src/screens/UpnpScreen.tsx:177-190` `clearMappings()`: `clearing` flag, `setClearMessage`, and `confirmClear` reset in the status effect (line ~53). Clear can run while a save is in flight; the status poll can close the confirm dialog mid-action.
34. `web/src/screens/UpnpScreen.tsx:52-54`: `if (confirmClear && !serviceActive) setConfirmClear(false)` runs on each render. Check the status resource refresh cadence against the clear flow.
35. `web/src/api.ts:727-748` `upnp()`, `saveUpnp()`, `upnpStatus()`, `clearUpnpMappings()`: the `true` third argument on the clear POST. Check whether it enables a retry on a non-idempotent POST that could clear twice.
36. `web/src/screens/UpnpScreen.test.tsx` (192 lines): check whether any test covers double submit, save racing read, or clear racing save.
37. `docs/dev/specs/2026-11-28-upnp-natpmp-design.md` (163 lines): spec claims about queued restarts and lock-free verbs. Compare the claims with items 1-7 and 13.
38. `docs/dev/core-api.md` (16-line diff): documented contract for `/api/v1/upnp/mappings/clear` (POST semantics, audit). Check it against items 11-12.
39. `internal/engine/security.go:121-124`: authz for clear uses `ConfigurationApply`, so clear can run while apply holds the same permission class. Check whether any apply path assumes exclusive use of that class.

Likely defect, unverified: item 12 (client disconnect cancels a restart, audit records failure for a restart that happened). Item 31 (double submit through stale `busy` closure).
