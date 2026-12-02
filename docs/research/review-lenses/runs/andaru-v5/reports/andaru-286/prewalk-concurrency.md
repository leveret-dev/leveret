> Pre-walk by a quick scout. Not complete, possibly wrong, and no limit on where the reviewer looks.

Ranked, most relevant first. Paths are in checkout `pr` branch.

1. `internal/engine/ddns.go` `schedule()` (~L278-340): holds `c.mu` across `c.entries(ctx)`, `c.read(ctx)` (runs `ip -j address` via `host.ReadLinks`, 2s cap; prefix read) and job publish. Lens: other holders of `c.mu` (`status`, `updateNow`, `handle`) stall behind it (obligation 5).
2. `internal/engine/ddns.go` `handle()` (~L456-500): bus result path takes `c.mu`, calls `c.entries(ctx)` with 10s timeout under the lock. Check the `st.Pending != r.Request` guard against a concurrent `schedule` that replaces Pending.
3. `internal/engine/ddns.go` `due()` (~L379-400): mutates `st.Pending = ""` when `PendingUntil` passed, inside a predicate-style function. Check every caller and whether it runs under `mu`.
4. `internal/engine/ddns.go` `updateNow()` (~L569-595): reads `asked`, sets `forced`, clears `Held`/`NextTry`, calls `nudge()`. It does not clear `Pending`. Check the interplay with an in-flight job and with `forced` staying set until `schedule` consumes it.
5. `internal/engine/ddns.go` `run()`/`nudge()` (~L118-135): `poke` is buffered 1 with non-blocking send; `timer.Reset` after the select. Check timer reset without drain against `go.mod` Go version (diff adds 2 lines to `go.mod`).
6. `internal/engine/ddns.go` `load()`/`save()` (~L140-175): lazy load under `mu`, `writeFileAtomic` to `<stateDir>/ddns-state.json`. Check for any other writer or reader of that file (`grep` found none in the PR tree) and the reset path (`cmd/andaru/reset.go` ~L166-193, `cmd/andaru/main.go` ~L104 exit 0) while the engine runs.
7. `internal/engine/ddns.go` `status()` (~L630-650): entries read before lock, `st.Hash != e.Hash` check under lock. Check for a config save landing between the two reads.
8. `internal/outbound/ddns.go` `handleDDNS()` (~L54-100): slot acquire via `select` on `slots`/`ctx.Done`; `jobCtx` deadline `job.Expires`; `if ctx.Err() != nil { return false, nil }` after the provider call. Redelivered job would repeat a provider update. Compare with the `s.sending` dedupe used for alias/ACME in `outbound.go` (~L298-310), which DDNS does not use.
9. `internal/outbound/ddns.go` L70: expiry checked before the slot wait; slot wait can outlive `job.Expires`. Check what `jobCtx` and the result publish do then.
10. `internal/outbound/outbound.go` ~L142-150: channel and semaphore setup (`ddnsDone`, `ddnsSlots`, `maxUpdates`). Verify `handleDDNS` receives `ddnsSlots` and not the fetch `slots`.
11. `internal/outbound/outbound.go` ~L186-200 and ~L258-275: dispatch `default` case with `acks.start(d.Seq)` and goroutine per message. Check ack ordering (`order` type) when a later DDNS seq completes before an earlier one, and the `d.Gap` branch for `ddns.Consumer` that acks while the first copy still runs.
12. `internal/outbound/outbound.go` ~L334-352 `retryLoop`: per-item goroutines, `running` WaitGroup, `defer running.Wait()` at L~151. Check whether DDNS results go through this retry path and whether `Stop` can hang on a stalled HTTP call (no bound seen on provider clients).
13. `internal/outbound/outbound.go` L58-62, L298-310, L442-481: `mu`/`noticeMu` shared with DDNS paths. Check that no DDNS code path takes these in the opposite order.
14. `internal/host/links_linux.go` ~L57-60, L170-195 `readCommand`: `exec.CommandContext` with 2s timeout. Check whether `cmd.Wait` can block on stdout pipes held by a child process, which would hold `c.mu` (item 1) past the timeout.
15. `internal/engine/ddns_api.go` ~L25-75: HTTP handler calls `status(r.Context())` and `updateNow(r.Context())`. Check handler cancellation vs lock hold, and server timeouts.
16. `internal/engine/api.go` (+5) and `internal/engine/ddns.go` `newDDNSCoordinator`: where `run(ctx)` is started and stopped relative to bus close and engine shutdown. Check goroutine leak and use after stop.
17. `internal/engine/events.go` L67 and `internal/engine/security.go` (+6): bus grants for `ddns-result/+` and `ddns-update/#`. Check grants during bus re-attach (`internal/bus/bus.go` L91 `attachMu`, `client.go`).
18. `internal/bus/bus.go` L91-100, L254-300 and `internal/bus/client.go`: durable redelivery of unacked `ddns-update/*` after outbound restart or session end. Relevant to item 8 (double provider update) and to `handleDDNS` return values.
19. `packaging/systemd/andaru-outbound.service` (+2/-1): restart and stop timing against a 3-minute job expiry. Check whether an in-flight job is cut mid-provider call.
20. `internal/dnsapi/dnsapi.go` (new, 232 lines) and `internal/acme/dns.go` (-216): DNS-01 code now shared between ACME and DDNS. Check package-level state, clients or caches used from both `acmeDNS01Slot` and `ddnsSlots` goroutines.
21. `internal/outbound/outbound.go` `ddnsClient` (package var, used in `handleDDNS`) and `internal/ddns/custom.go`, `duckdns.go`, `rfc2136.go`: shared HTTP client across concurrent jobs. Check timeouts and any per-call mutable state.
22. `internal/config/ddns.go` (new, 332 lines), `internal/config/sqlite.go` L260-340 (staged files with `O_EXCL`), `internal/config/changes.go` (+/-20): DDNS entries read by the engine while config saves or applies run. Check snapshot consistency between `entries(ctx)` reads and apply.
23. `internal/config/secrets.go` (+10): secrets resolved at schedule time and carried in the job. Check resolution against a concurrent secret rotation.
24. `cmd/andaru/ctl.go` ~L340-365: new `go func()` with `select` on a `done` channel. Shortcut comment at L348 admits a goroutine leak on a blocked read. Check that the diff did not extend it.
25. `docs/dev/core-api.md` L719 and `docs/superpowers/plans/2026-11-29-ddns-slice1.md` L27-44, L75: claims "after each save and apply" nudge, "a restart sends nothing already published", and "the bus delivers it again". Check each claim against the code: grep `nudge(` callers and `ddns-state.json` load timing.
26. `internal/engine/ddns_test.go` (313 lines) and `internal/engine/ddns_api_test.go`: check for sleeps or timing waits, and whether any test forces the `schedule` vs `handle` vs `updateNow` overlap (obligation 7).
27. `internal/outbound/outbound_test.go` (+119/-?) and `internal/ddns/ddns_test.go`, `api_test.go`: same check for forced interleavings and for test-only timeouts.

Likely defect, one line: `internal/outbound/ddns.go` returns `(false, nil)` after a completed provider call when `ctx` ends (item 8); a redelivered job can repeat the update with no result recorded for the first run.
