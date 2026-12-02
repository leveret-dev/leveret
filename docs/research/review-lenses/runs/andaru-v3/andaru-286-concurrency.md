# andaru#286 — lens: concurrency and timing (discovery stage)

Nothing was run; every candidate comes from reading the code. Paths are relative to the checkout.

## 1. Candidates

### C1. A changed entry starts a second job while the first is still in flight — High, supported, likely
- `internal/engine/ddns.go:294-298` (state reset on a hash change), `:471` (the late result is dropped),
  `internal/outbound/outbound.go:201-222` (no per-entry ordering).
- **Wrong:** `schedule` replaces the entry's state when its hash differs, which clears `Pending` without waiting
  for the running job to answer or expire. The same pass publishes a new job. andaru-outbound runs both at once.
- **Scenario:** job J1 (address A1) is in flight: a slow provider, a slow check service, or a wait for one of
  the 4 slots. The operator saves the entry (another source or uplink, a family toggled, or only `enabled` or
  `name`; all are in the hash). The save nudges the coordinator, which sends J2 with A2. J2 finishes first, J1
  lands after it. The record holds A1. The engine drops J1's result (`Pending` is J2) and records A2 as published.
  Nothing is due again until the address changes or `forceAfter` passes (off when 0).
- **Second effect:** for Cloudflare, DigitalOcean and Porkbun the two jobs can both find no record and both
  create one (`internal/ddns/api.go:71-93`, `:171-193`, `:230-254`). Later updates patch only `Result[0]`, so
  the second record keeps a stale address for good.
- **Reasoning:** every other path keeps one job per entry: Update now waits behind `Pending`, and an expired job
  runs under a context that ends at `Expires`. Only the reset path breaks that.

### C2. Update now is lost when its job gets no answer — Medium, supported, likely
- `internal/engine/ddns.go:320` (`delete(c.forced, e.ID)` at publish), `:383-390`, `:420`.
- **Wrong:** the forced flag is cleared when the job is published, not when it is answered. A timed-out job
  marks no family `failed`, so the retry has `Due` false. With `Current == Published`, `job` returns `send == false`.
- **Scenario:** andaru-outbound is down, reconnecting, or all 4 slots are busy for 3 minutes. The operator asks
  for Update now and gets 202 with an audit success. The job expires. The engine counts one failure and never
  sends again. `Failures` stays 1 and `NextTry` stays set until an address changes; the families show no error.
- **Same shape:** a check source after a timeout. `LastCheck` was set at send (`:449`), so the next check waits
  for the 5-minute interval, not the backoff.

### C3. Jobs wait for a slot with no expiry re-check; slow entries make healthy ones fail — Medium, supported, likely
- `internal/outbound/ddns.go:70-81`, `internal/outbound/outbound.go:144`, `internal/engine/ddns.go:383-390`.
- **Wrong:** expiry is tested before the wait for one of 4 slots, not after. The 3-minute deadline covers the
  queue time too.
- **Scenario:** five or more entries, four of them on an endpoint that hangs. Each of those holds a slot for
  up to the 30 s client timeout per request, several requests per job, up to 3 minutes. A healthy entry's job
  waits in the queue, then runs with little or no time left and fails with `context deadline exceeded`. The
  engine records "andaru-outbound did not answer", backs off and, after 3 such failures, raises `ddns/<id>` for
  an entry whose provider is fine. Its record is not updated meanwhile.
- **Also:** a job that gets its slot after `Expires` still runs `ddns.Run` and publishes a result that nobody reads.
- **Also:** acks go in order, so one 3-minute job holds the cursor. The bus sends at most 64 unacked events
  (`internal/bus/conn.go:37`).

### C4. Persisted wall-clock times have no upper bound after a backward clock step — Medium, supported, suspicion
- `internal/engine/ddns.go:384-385` (`PendingUntil`), `:397-398` (`NextTry`), `:426` (`LastCheck`), `:419` (`PublishedAt`).
- **Wrong:** all four are wall-clock times stored in `ddns-state.json` and compared with `now` with no sanity cap.
- **Scenario:** the box writes state while its clock is ahead (bad RTC, or no RTC before NTP), then the clock is
  corrected backwards. `now.Sub(st.LastCheck) < ddnsCheckEvery` stays true, so a check source stops checking until
  the clock catches up, unless the uplink's own address changes. `NextTry` in the future blocks retries.
  `PendingUntil` in the future keeps the entry "updating" if the result was lost.
- **Forward step:** a job published before NTP sync has `Expires` in the past once the clock jumps. outbound
  skips it as expired (`internal/outbound/ddns.go:70`) and the engine counts one false failure at boot. Low.
- **Would settle it:** whether the image guarantees a synced or monotonic-safe clock before `andaru-engine`
  starts, and whether the clock can step back in practice.

### C5. IPv6 pick can alternate between two addresses — Medium, supported, suspicion
- `internal/engine/ddns.go:241` (`s.ValidLifetime > bestLife`).
- **Wrong:** the pick compares remaining valid lifetimes as read at that moment. Remaining lifetimes count down
  and are refreshed by each router advertisement.
- **Scenario:** an uplink with two stable global addresses whose prefixes are refreshed at different times (two
  routers, or SLAAC plus DHCPv6). The address refreshed last has the longer remaining lifetime. Each 60 s read
  can pick the other one, and each flip sends an update. The record flaps and the provider may rate-limit.
- **Would settle it:** `ip -j address` output on such an uplink over a few minutes.

### C6. API requests and result handling wait behind the coordinator's lock — Low, default, sure
- `internal/engine/ddns.go:279-288` (`schedule` holds `c.mu` over `c.entries`, `ip -j address` with a 2 s
  timeout, the prefix files, every publish and the state write), `:461-476` (`handle` holds it over a store read
  with a 10 s timeout), `:577`, `:635`.
- **Scenario:** `GET /api/v1/status/ddns` and `POST /api/v1/ddns/{id}/update` block for as long as a schedule
  pass or a result takes. The bound is 2 s plus the store read, and 10 s in `handle`. `updateNow` and `status`
  read the store before taking the lock; `schedule` and `handle` read it while holding the lock.
- **Deadlock check:** none found. `nudge` never blocks, and no bus subscriber calls back into the coordinator.

### C7. A failed publish still consumes the check interval — Low, latent, likely
- `internal/engine/ddns.go:448-450` against `:312-319`.
- **Wrong:** `job` sets `st.LastCheck = now` before the publish. When the publish fails, the loop continues and
  the state is saved with the new `LastCheck`.
- **Scenario:** the bus refuses or fails the publish once. The check does not run for 5 minutes.

### C8. A stale failure can raise a notice the new entry never clears — Low, supported, suspicion
- `internal/engine/ddns.go:470-484`, `:516-517`, `:294-298`.
- **Wrong:** `handle` does not compare `st.Hash` with the entry it just read.
- **Scenario:** J1 fails with a stop answer. The operator has already saved a fix, and the result arrives
  before the nudged schedule runs. `handle` raises `ddns/<id>` against the old state. `schedule` then resets the
  state. If the new entry cannot send (unresolved secret, no address yet) the notice stays up with no failure
  behind it. A reset never clears a raised notice at all: only a success, a disable or a delete does.

### C9. Delegated prefix changes are seen up to 60 s late; the design promises a trigger — Low, default, likely
- `internal/engine/socket_linux.go:162-166`, `:241-245` (nudges on save and apply only).
- **Wrong:** the design (`docs/superpowers/specs/2026-11-29-ddns-design.md`, "Watching addresses") says the
  engine also reads on `andaru-prefixes.path`'s change. The code has no such nudge. The PR body lists only the
  60 s timer, saves and applies.
- **Would settle it:** whether a prefix change always produces an `apply/+` event.

### C10. The concurrency promises of the outbound consumer have no test — Medium, default, sure
- `internal/outbound/outbound_test.go` (`TestDDNSJobs`), `internal/engine/ddns_test.go`.
- **Wrong:** the PR states "acked in order, with at most 4 jobs at once". `TestDDNSJobs` sends jobs one after
  another and never has two in flight. Nothing tests the slot limit, ordered acks, a session that ends mid-job,
  a redelivery after a gap, or a job that expires while it waits for a slot.
- **Engine side:** every coordinator test calls `schedule` and `handle` from one goroutine. No test covers a
  result that arrives after a hash change (C1, C8), or an Update now that times out (C2): the timeout test uses
  a first publish, where `Published` is empty, so the retry is due for another reason.
- **Timing hope:** `none()` waits 300 ms for "no result" after the restart. A slow session start makes the
  check pass without testing anything.

### C11. Update now for an entry deleted in between leaves a forced flag — Nit, latent, sure
- `internal/engine/ddns.go:570-584`.
- **Wrong:** the entry list is read before the lock. A delete plus a schedule pass between the two leaves
  `forced[id]` and `asked[id]` set for an entry that no longer exists. Neither map is ever pruned.

## 2. Inventory

Obligations: O1 observe-then-act, O2 state across suspension, O3 protection complete, O4 bystanders, O5 progress,
O6 lifecycle overlap, O7 tests force the overlap.

| # | Actor | Shares | Verdict |
|---|---|---|---|
| 1 | `ddnsCoordinator.run` / `schedule` (engine goroutine) | `state`, `forced`, `told`, state file; reads store, links, prefix files | O3 holds: every access is under `c.mu`. O1 fails: C1, C7. O5: C6. O2: C4. |
| 2 | `ddnsCoordinator.handle` (bus consumer goroutine) | same state | O3 holds (lock; `Pending` matched against `r.Request`). O1: C8. A crash before `save` redelivers the result, because the cursor moves only after the handler returns. A crash after it finds `Pending` empty and drops the copy. Holds. |
| 3 | `updateNow` / `status` (HTTP goroutines, many at once) | `forced`, `asked`, `state` | Rate limit is checked and set under the lock: holds. C2, C6, C11. |
| 4 | Save and apply hooks (`nudge`) | `poke` channel | Never block; a nudge during a pass is kept by the 1-slot buffer. Holds. |
| 5 | andaru-outbound session loop and `handleDDNS` goroutines | bus cursor, 4 slots, `ddnsAcks` | `ddnsAcks` is used only in the loop goroutine: holds. One job per sequence number via `has`. C1 (no per-entry order), C3. A session that ends mid-job leaves it unacked and it is run again; the providers' updates are idempotent. Holds. |
| 6 | andaru-outbound down, restarting or reconnecting | durable log | Backlog is skipped by `Expires`. The engine fails the job after 3 minutes. Holds, except C2. |
| 7 | Engine restart | `ddns-state.json` | Atomic write with a unique temporary name; one writer. `Pending` survives. `forced` and `told` are memory only: a disabled or deleted entry's notice is cleared again at start. Holds. |
| 8 | Engine shutdown | bus, coordinator | `lifetime` is cancelled before `stopDDNS` waits. `handle` is bounded at 10 s. A publish after the bus closes is logged. Holds. |
| 9 | Second job for the same entry | provider record | C1. |
| 10 | Two entries with the same host name and family | provider record | Not examined in config validation. Find-then-create could duplicate records. Suspicion only. |
| 11 | Kernel, DHCP, router advertisements (addresses change at any time) | link addresses | An address that changes during a pending job is re-read by the nudged pass after the result. Holds. C5. |
| 12 | Prefix delegation writer | prefix view files | A read error sets `Waiting` and keeps `Published`. Holds. C9. Whether the writer is atomic: not checked. |
| 13 | Clock (NTP step) | `PendingUntil`, `NextTry`, `LastCheck`, `PublishedAt`, `Expires` | C4. `asked` uses a monotonic reading: holds. |
| 14 | Other notification sources and the notify layer | `ddns/<id>` key | Raise and clear are published under `c.mu`, so they keep their order. Holds. |
| 15 | Other outbound work (deliveries, alias fetches, ACME) | session, `aliasFailed` channel | DDNS has its own slots. A failed result publish ends the session, as alias fetches do. Holds. |
| 16 | Other DNS clients editing the same record at the provider | record | Find-then-update is not atomic; tolerated: the next change or `forceAfter` corrects it. |
| 17 | Bus retention and pruning | job and result events | A gap is acked and logged; the job expiry covers the loss. Holds. |
| 18 | Providers (`internal/ddns`), `internal/dnsapi` | package maps `providers`, `Endpoints`, `TSIGAlgorithms` | Read-only after start. Each job builds its own client. Families run one after another. Every request carries the job's context, RFC 2136 included. Holds. |
| 19 | Tests | — | O7: C10. |

## 3. Outside my lens

- Security: DDNS jobs carry resolved secrets and are published durable, so they sit in the bus's SQLite log for
  the retention time. The ACME code avoids exactly that (`internal/outbound/outbound.go:132`).
- Correctness: when several records exist, only `Result[0]` is patched (`internal/ddns/api.go:79`, `:179`).
- Correctness: the hash covers `enabled`, `name` and `forceAfter`, so any of them resets the published state
  and re-sends.
- Correctness: `handle` treats a result with no outcome at all as a success and clears the failure count.
- Diagnosis: a job that runs out of time is reported as "andaru-outbound did not answer", and no family shows
  the error.

## 4. Not checked

- `-race` runs, or any run at all.
- Whether the prefix view files are written atomically.
- `Store.read` locking and how long a store read can block.
- The audit v5 migration against a concurrent open.
- `internal/ddns/custom.go` beyond its use of the context.
- The CLI, the schemas, OpenAPI and the man pages.
- Whether a mixed-version engine and outbound can run together (the bus grants differ).
