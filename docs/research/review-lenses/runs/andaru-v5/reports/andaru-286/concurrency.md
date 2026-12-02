# andaru#286, lens `concurrency`: discovery report

Method: read the PR body and the diff of `internal/engine/ddns.go`, `ddns_api.go`, `internal/outbound/ddns.go`,
`outbound.go`, `internal/ddns/ddns.go`, `rfc2136.go`, `api.go` (Cloudflare, Hetzner head, DigitalOcean call
sequence), the wiring in `socket_linux.go`, and the other side in `internal/bus` (`Publish`, `Consume`, `deliver`,
`prune`), `internal/outbound/order.go`, `internal/config/ddns.go` (`Store.DDNS`, hash), `internal/config/history.go`
(`withConfig`), `internal/host/links_linux.go`. Nothing was run. The pre-walk subagent ran and its list was used.

## 1. Candidates

| # | Reach | Confidence | Where | What is wrong |
|---|-------|------------|-------|---------------|
| C1 | supported | likely | `internal/outbound/ddns.go:74-80`, `outbound.go:144` | One global pool of 4 slots, no fairness per entry or provider. Slow failing jobs starve healthy entries, which the engine then blames on andaru-outbound. |
| C2 | supported | likely | `internal/engine/ddns.go:294-298` | A changed hash discards `Pending`, so a second job for the same entry is published while the first may still run. Nothing in andaru-outbound serialises jobs per entry. |
| C3 | supported | suspicion | `internal/ddns/api.go:70-93` (Cloudflare), `:165-185` (DigitalOcean), Hetzner and Porkbun alike | Find-then-create and find-then-patch are not atomic. Two overlapping jobs for one name both find nothing and both create. |
| C4 | supported | likely | `internal/outbound/ddns.go:86-89`, `outbound.go:147-148`, `order.go:17-30` | A job that already reached the provider is run again after a session loss, with its old address, concurrently with newer jobs. The stale write can land last. |
| C5 | default | sure (mechanism), likely (consequence) | `internal/engine/ddns.go:383-390` vs `internal/outbound/ddns.go:80` | The engine's timeout and the job's own deadline are the same instant. A result that was produced in time loses the race and is dropped. |
| C6 | supported | sure | `internal/outbound/ddns.go:70-79` | Expiry is checked before the slot wait and not after it. A job that expires in the queue still takes a slot and publishes a failure nobody reads. |
| C7 | default | likely | `internal/engine/ddns.go:278-337`, `:461-523` | `c.mu` is held across the config read (5 s cap), `ip` (2 s cap), bus inserts and an fsync. `status`, `updateNow` and the result consumer wait behind it. |
| C8 | supported | likely | `internal/engine/ddns.go:448-450`, `:312-319` | `job()` sets `st.LastCheck = now` before the publish. A failed publish loses the check for 5 minutes. |
| C9 | supported | likely | `internal/engine/ddns.go:320`, `:383-400`, `:420` | A timed-out job is not retried as such: `forced` was already deleted and no family is marked `failed`. An Update now whose job is lost is never sent again. |
| C10 | latent | likely | `internal/engine/ddns.go:570-589` | `updateNow` checks "enabled entry" before it takes the lock. A delete or disable in between leaves `forced[id]` and `asked[id]` set for good. |
| C11 | supported | suspicion | `internal/engine/ddns.go:584`, `:308-311` | `forced` survives when no job can be built (family waiting, secret unresolved). It fires at an arbitrary later time, after the API answered 202 long before. |
| C12 | latent | suspicion | `internal/engine/ddns.go:287`, `:384`, `:397`, `:580` | Every time comparison is wall clock (`UTC()` drops the monotonic reading) against persisted wall times. A backward clock step freezes `Pending`, `NextTry` and the Update now limit. |
| C13 | default | sure | `internal/outbound/outbound_test.go` `TestDDNSJobs`; `internal/engine/ddns_test.go` | No test forces any overlap. The limit of 4, ordered acks, the redelivery path and the engine's lock are untested. `none()` proves acks with a 300 ms sleep. |
| C14 | default | likely | `internal/engine/ddns.go:312-314` (`publish(..., true)`), `internal/bus/bus.go:245` | **outside lens.** Jobs carry the entry's secrets and are published durable, so API tokens and TSIG keys are written to the bus's SQLite log. |
| C15 | supported | suspicion | `internal/engine/ddns.go:416-420`, `:516-522` | **outside lens.** `Failures` only resets on a result without failure. If the failed family then goes `Waiting`, no job is built and the count and notice stay. |

### Detail

**C1. Slot starvation.**
Scenario: five or more entries, four of them on a provider that blackholes (each HTTP call runs to the 30 s client
timeout, several calls per job, up to the 3 minute deadline). Their retries (backoff 5 s to 5 min) keep the 4 slots
full. A healthy entry's job waits at `slots <- struct{}{}` past `job.Expires`.
Consequence: the healthy entry is not updated; the engine counts "andaru-outbound did not answer", backs off, and
after 3 raises "Dynamic DNS for X is failing" for an entry with nothing wrong. Ordered acks also hold every later
ack behind the slowest job.
Reasoning: `ddnsSlots` is one channel for all entries; `handleDDNS` has no bound on the wait other than the session's
context.

**C2. Two jobs for one entry.**
Scenario: a job is in flight; the operator saves the entry again (any field, including the name, or a secret
rotation). `schedule` builds a fresh `ddnsEntryState`, `Published` is empty, so the entry is due and a second job
goes out at once. Both run in andaru-outbound.
Consequence: two writers on one record with no ordering. With the same address it is usually harmless; with C3 it
creates duplicates; if the address changed in between, the older write can land last and the engine records the
newer one as published. The old job's result is dropped.
What would settle it: a test that changes `Hash` while `Pending` is set and counts the jobs.

**C3. Find-then-create race.**
Scenario: C2, or two entries for the same host name and family (the config checks only that names are unique, not
host names), or C4. Both jobs GET, find no record, both POST.
Consequence: on a provider that accepts duplicate records (DigitalOcean, from memory) the name keeps two A records;
later updates patch only `found[0]`, so the other stays stale for good and clients reach a dead address part of the
time. On a provider that refuses an identical record (Cloudflare, from memory) one job fails and is retried, which
heals it.
Rests on memory of the providers' duplicate rules; their API documentation would settle it.

**C4. Replay of a completed job.**
Scenario A: `Run` finishes, the session's context ends before or during the result publish (engine restart, bus
drop, andaru-outbound restart). `handleDDNS` returns `(false, nil)`; the job is redelivered and runs again if
younger than 3 minutes.
Scenario B: J1 (address A) completes and its result is published, but its ack waits behind an earlier slow job
(`order.finish`). The address changes, the engine sends J2 (address B), which completes. The session drops. J1 and
J2 are both redelivered and run concurrently; J1 may finish last.
Consequence: the provider holds A while the engine's state says B is published. Both replayed results are dropped
(`Pending` is empty). The record stays wrong until the address changes again or `forceAfter` passes, which may be
never.
Reasoning: jobs carry a fixed address and nothing compares a job against a newer one for the same entry.

**C5. Timeout equals deadline.**
`PendingUntil` is `job.Expires`, and `jobCtx` ends at `job.Expires`. `schedule` returns `PendingUntil.Sub(now)` as
its next wake, so the engine's timer fires exactly when the job's context ends.
Scenario: IPv4 succeeds at 2:50, IPv6 hangs to 3:00. The result (IPv4 OK, IPv6 failed) is published just after
3:00. The engine has already cleared `Pending` and counted "andaru-outbound did not answer".
Consequence: the IPv4 success is never recorded, the wrong reason is logged and shown in the notice, and IPv4 is
sent again. A margin between the two times would remove the race.

**C6. Expiry not rechecked after the wait.** Follows from C1: the job takes a slot, `Run` fails at once on the dead
context, and a failure is published that the engine drops. Cost: a slot turn and a misleading "not updated" warning
in andaru-outbound's journal.

**C7. Lock held over I/O.**
`schedule` holds `c.mu` over `c.entries` (store, up to 5 s), `c.links` (`ip`, up to 2 s), one SQLite insert per job
and notice, and `writeFileAtomic` with fsync. `handle` holds it over `c.entries` with its own 10 s timeout.
Consequence: `GET /api/v1/status/ddns` and `POST .../update` stall for seconds while the store is busy (a save or
an apply holding it), and results queue behind the consumer. Bounded, so no deadlock: `Bus.Publish` calls only
live subscribers in the publisher's goroutine, and none of them takes `c.mu`.
Unexamined part: whether `cmd.Wait` in `readCommand` can outlast the 2 s when a child keeps the stdout pipe.

**C8. `LastCheck` set before the publish.** If `bus.NewEvent` or `publish` fails, `schedule` continues with
`LastCheck = now` saved. A check-source entry then waits 5 minutes before it asks again, although nothing was
asked. Same after a job that times out (C9).

**C9. Lost jobs are not retried on their own.**
`delete(c.forced, e.ID)` runs at publish. When the job times out, `due` calls `failed`, but no family gets
`Result = "failed"`, so `Due` in the next `job()` is false unless another reason holds.
Consequence: an Update now sent while andaru-outbound is down returns 202, is audited as a success and never
happens. `Failures` stays above 0 with nothing due, so the count and a raised notice persist until some later job
succeeds.

**C10 and C11. `forced` outlives its request.** No cleanup path exists for an entry that is deleted, disabled or
unable to build a job. Consequence: a small unbounded map for deleted IDs, and a forced update (which also bypasses
`Held`) at a time the operator did not choose.

**C12. Wall clock.** Scenario: the clock is ahead at boot and NTP steps it back. `now.Before(st.PendingUntil)` and
`now.Before(st.NextTry)` stay true for the size of the step; `c.now().Sub(last) < ddnsNowEvery` stays true, so
Update now answers 202 and does nothing. A forward step is benign (one spurious timeout, one early `forceAfter`).
What would settle it: whether the image guarantees time sync before the engine starts.

**C13. Tests.** `TestDDNSJobs` sends jobs one after another and never has two running. Its proof that "every job
was acked" is `none()` with a 300 ms wait before `b.stop()`: a slow ack makes it fail, and a missing ack inside
the window would pass. The engine tests drive `schedule` and `handle` from one goroutine with a fake clock; none
changes the hash while a job is pending, delivers a result after the timeout, or calls `updateNow` during
`schedule`. The PR body says `go test -race` was not run.

**C14 (outside lens).** `session` in `outbound.go:132` says of ACME: "an order carries credentials, so it is never
in the bus's log". DDNS jobs carry `Secrets` and use `durable = true`, so each job's payload sits in the `events`
table until every consumer is past it and `prune` runs, or up to the 7 day retention when a consumer lags.

## 2. Inventory

Actors: (a) coordinator goroutine `run`/`schedule`; (b) bus consumer goroutine calling `handle`; (c) HTTP handlers
`status` and `updateNow`; (d) save and apply callbacks calling `nudge`; (e) andaru-outbound session loop and one
goroutine per job; (f) the bus (redelivery, gap, prune); (g) the operator saving or deleting an entry; (h) the
platform (address changes, clock steps, systemd restarts); (i) providers and other writers of the same DNS name;
(j) a second andaru-outbound connection (`Detached`).

| Shared thing | Readers and writers | Obl. 1 observe/act | Obl. 2 across suspension | Obl. 3 protection | Obl. 4 bystanders | Obl. 5 progress | Obl. 6 lifecycle |
|---|---|---|---|---|---|---|---|
| `c.state`, `forced`, `asked`, `told`, `loaded` | a, b, c | Holds inside the lock. `updateNow` checks the entry outside it: C10. | Entries snapshot vs state: tolerated by the hash check in `status` and `schedule`. | Every access is under `c.mu` (checked all four entry points; `due`, `job`, `failed`, `tell`, `observe` are only called from them). | Save resets state by hash: C2. | C7. | `load` is lazy under the lock; consumer starts before `run`: fine. |
| `st.Pending` / `PendingUntil` | a writes, b clears | Result matched by job ID: holds. Reset on hash change: C2. | Timeout vs result: C5. | Under `c.mu`. | Clock step: C12. | Bounded by 3 min. | Persisted before restart except between publish and `save`; the lost case resends: tolerated. |
| `ddns-state.json` | a, b write | n/a | n/a | Single writer process, atomic rename, under `c.mu`. | `andaru reset` while the engine runs: unexamined. | fsync under lock: C7. | Corrupt or missing file starts empty: resends everything once: tolerated. |
| Bus topic `ddns-update/<id>` | a writes, e reads | Job address fixed at publish: C4. | Redelivery after session loss: C4. | Ordered acks cover the cursor, not job order per entry: C2, C4. | Other consumers' prune: no effect. Secrets in the log: C14. | Slots: C1, C6. Window 64 is above 4 slots: fine. | Consumer declared at engine start, so jobs before attach are kept: holds. |
| Bus topic `ddns-result/<id>` | e writes, b reads | Holds (ID match). | `handle` error is retried by the bus and blocks later results until the store answers; bounded by job expiry: tolerated. | n/a | Gap is logged and jobs expire: tolerated. | `handle` holds the lock up to 10 s: C7. | `stopDDNS` waits for the handler; handler uses its own 10 s context: bounded. |
| `ddnsSlots`, `ddnsAcks`, `ddnsDone` | e | n/a | n/a | `ddnsAcks` is touched only by the session loop: holds. `handleDDNS` gets `ddnsSlots`, not the fetch slots: checked. | Errors reuse `aliasFailed`: ends the session, as intended. | Goroutines select on `ctx.Done`; `defer cancel()` runs before `running.Wait()`: no hang. | Session end cancels jobs, which are redelivered: C4. |
| Provider record | e (several jobs), i | Find then create or patch: C3. RFC 2136 delete and insert are one UPDATE: holds. DuckDNS and Custom are one request: hold. | Addresses read at schedule time, written later: stale by design, corrected at the next read. | None across jobs: C2, C3, C4. | Another entry with the same host name: C3. A fleet peer publishing the same name: unexamined. | Every call has the job's context; `miekg/dns` uses `ExchangeContext` with a 10 s timeout: bounded. | n/a |
| Links and prefix view | a reads, h writes | Address may change during a pending job; the result sets `Current` back, then `nudge` rereads: tolerated. | same | n/a | n/a | `ip` capped at 2 s. | n/a |
| `poke` channel and timer | a, b, c, d | Buffer of 1, non-blocking send: a nudge during `schedule` is kept. | n/a | n/a | n/a | `max(next, 1s)` prevents a spin; Go 1.27 makes `Reset` without drain safe. | `run` exits on `ctx.Done`; waited for at shutdown. |
| Notification `ddns/<id>` | a, b write | `told` is memory only; after a restart clears are sent once more: harmless. | n/a | Under `c.mu`. | State reset by hash keeps a raised notice until the next success: noted in C15. | Publish under lock: C7. | Deleted entry: cleared, then state dropped: holds. |

Obligation 7 (tests force the overlap): fails for every row, see C13.

## 3. Outside my lens

- `own()` returns the first IPv4 address of scope global, which includes RFC 1918 addresses behind a second NAT.
- A rate-limited Update now answers 202 and is audited as a success though nothing was asked.

## Not checked

- `andaru reset` or any other writer of `<stateDir>` while the engine runs.
- Whether `readCommand`'s `cmd.Wait` can outlast its 2 s timeout.
- `custom.go`, `duckdns.go`, Porkbun and the rest of Hetzner beyond their call sequence.
- The providers' rules on duplicate records (C3 rests on memory).
- Fleet or HA peers that may publish the same name.
- The config semantic checks and the CLI, beyond host-name uniqueness.
- No test was run, `-race` included.
