# andaru#286, lens: resources (bounds and lifetime)

Nothing was run; every candidate comes from reading `git diff base pr` and the code on the other side.

## 1. Candidates

### C1. `forceAfter` plus a provider that answers "unchanged" loops without pause
- Impact: High. Reach: supported (`forceAfter` set, provider cloudflare, hetzner, digitalocean or porkbun). Confidence: likely.
- Where: `internal/engine/ddns.go:419-420` (stale makes the family due), `internal/engine/ddns.go:505-507` (`PublishedAt` moves only when `!Unchanged`), `internal/engine/ddns.go:524` (`nudge` after every result), `internal/ddns/api.go:74-76,132-133,168-170,224-226` (the four API providers return `Unchanged` when the record already holds the address).
- Scenario: an entry has `forceAfter: 25` and its address does not change for 25 days.
  1. `job()` computes `stale = true` and sends the family as due.
  2. The provider finds the record already correct and returns `OK, Unchanged`.
  3. `handle()` records `unchanged`, leaves `PublishedAt` as it was, resets `Failures` and `NextTry`, and nudges.
  4. `schedule()` runs at once; `due()` returns 0; `stale` is still true; a new job goes out.
- Outcome: one job per round trip (about a second), with no backoff because each one succeeds. It lasts until the address changes. Each turn costs:
  - a zone lookup and a record lookup at the provider (and a check-service request for a `check` source);
  - two durable bus events, the job carrying the credentials;
  - two fsynced state-file writes and two store reads;
  - two info log lines.
- Likely consequence: the provider rate-limits the token (Cloudflare allows 1,200 requests per 5 minutes), which turns into failures and a notice, then the loop resumes.
- Not affected: Custom, DuckDNS and RFC 2136 return plain `OK`, so `PublishedAt` moves.
- Test gap: `TestDDNSForceAfter` (`internal/engine/ddns_test.go:144`) stops after the forced job is published. It never answers it `Unchanged`.
- To settle: answer the forced job with `{OK: true, Unchanged: true}` in that test and call `schedule` again; a second job appears.

### C2. Four slots shared by up to 256 entries: slow entries make healthy ones fail
- Impact: Medium. Reach: supported (more than 4 entries, some with a slow endpoint). Confidence: likely.
- Where: `internal/outbound/ddns.go:20` (`maxUpdates = 4`), `:70-81` (expiry is checked before the slot wait, not after), `internal/engine/ddns.go:40,383-390` (`ddnsJobFor` is both the job's deadline and the engine's wait).
- What the bound limits: jobs running. What costs: slot time. One job may hold a slot for the full 3 minutes:
  - two check services at 30 s each, per family;
  - then the provider calls at 30 s each;
  - all of it cut only by the job's deadline.
- Scenario: 4 entries point at an endpoint that accepts and stalls (Custom URL, RFC 2136 server, a check service). They hold all 4 slots for 180 s. Jobs of the other entries, published in the same pass, wait in `handleDDNS` for a slot.
- Outcome: when a waiting job gets a slot its deadline has passed. It runs anyway with a dead context and fails at once. The engine has already counted "andaru-outbound did not answer". The healthy entries back off, and after 3 rounds raise "Dynamic DNS for X is failing". The slow entries retry every 5 minutes at most and take the slots again.
- Worst-case throughput: 4 jobs per 3 minutes, against 256 entries the schema admits (`schema.json`, `ddns.maxItems`).
- Also: there is no margin between the two 3-minute clocks. A job that ends at its deadline publishes a result the engine has already given up on, so a family that succeeded early in that job is recorded as a failure and sent again.

### C3. Credentials stay in the bus's durable log, up to 7 days
- Impact: Medium. Reach: default. Confidence: likely.
- Where: `internal/engine/ddns.go:314` (`c.publish(ddns.Topic(e.ID), payload, true)`), `internal/bus/consumer.go:320-352` (prune), `internal/bus/bus.go:121` (7-day default retention).
- A job holds the entry's secrets in clear. Published durable, it is written to the bus's event table.
- Release: the prune deletes an event only once every consumer's cursor has passed it, otherwise at 7 days. One consumer that lags or is detached keeps every job, with its credentials, for the full 7 days. That includes credentials since rotated and those of deleted entries.
- The code base states the opposite rule for the same case: `internal/outbound/outbound.go` (ACME) "Not a consumer: an order carries credentials, so it is never in the bus's log".
- To settle: read the bus database after one job; check whether `stateDir` backups include it.

### C4. Durable jobs pile up while andaru-outbound is away
- Impact: Low to Medium. Reach: supported (outbound stopped or crash-looping for hours or days). Confidence: suspicion.
- Where: `internal/engine/ddns.go:383-390,314`.
- With no consumer attached, each entry gets a new durable job every 3 minutes plus backoff (5 minutes at most): about 7 to 11 jobs per entry per hour. None is ever acked, so only the 7-day age prune removes them.
- Figures:
  - 5 entries at about 1 KB per job: about 9 MB over 7 days.
  - 256 entries at about 1 KB: about 470,000 events, about 470 MB.
  - Custom at the schema's maxima (URL 2,048, 16 headers of 1,024, body 4,096, 8 secrets of 8,192): up to about 86 KB per job, tens of GB.
- I found no size cap on the bus log (`internal/bus`: only `MaxPayload` and age).
- Each entry also publishes a durable notice event on every failure from the third on (`internal/engine/ddns.go:535-537`; `tell` suppresses repeated clears, not repeated raises).
- To settle: whether the alias-fetch jobs already accept the same growth, and what bounds the bus database's disk.

### C5. Porkbun: the whole zone is downloaded on every job, and a zone over 1 MiB can never be updated
- Impact: Medium (the entry never updates). Reach: supported (a large zone). Confidence: likely for the download, suspicion for the size failure.
- Where: `internal/dnsapi/dnsapi.go:216-231` (`PorkbunDomain` posts `/dns/retrieve/<domain>`, which lists every record, to read one status field), `:120-131` (`io.LimitReader(resp.Body, maxProviderBody)` then `json.Unmarshal`).
- A body over 1 MiB is cut silently, fails to decode, and comes back as `porkbun: find the domain: unreadable answer`. That is a retryable failure, so it repeats every 5 minutes for good, with an error that names the wrong cause.
- At about 150 bytes per record the limit is near 7,000 records.
- The lookup code moved here from ACME. Dynamic DNS reaches it far more often: on every due job, not once per certificate.
- To settle: Porkbun's answer size for a large zone, and whether a cheaper existence call exists.

### C6. A new HTTP transport per request group, never closed
- Impact: Low. Reach: default. Confidence: sure about the code, likely about the effect.
- Where: `internal/outbound/ddns.go:38` (`http.DefaultTransport.(*http.Transport).Clone()` inside `ddnsClient`), called from `internal/ddns/ddns.go:202` and each provider's `Update`.
- One job builds up to 4 transports (one check client per family, one or two provider clients). Nothing calls `CloseIdleConnections`. Each kept-alive connection, its TLS state and its two goroutines stay until the cloned 90 s idle timeout.
- The repository's own rule: `internal/netplane/driver/httpclient.go:22` "Callers must call CloseIdleConnections when done", followed by every driver.
- Bounded, not a true leak. At 256 `check` entries on the 5-minute cycle: a few hundred idle sockets at any time. No connection is ever reused, so every check is a fresh TLS handshake to the check service.

### C7. The state file is rewritten and fsynced on every pass, changed or not
- Impact: Low. Reach: default (also with no entry at all). Confidence: sure.
- Where: `internal/engine/ddns.go:335` (`c.save()` at the end of every `schedule`), `:523` (again per result), `internal/engine/fleet_secrets.go:159-189` (`writeFileAtomic` syncs).
- At least 1,440 create, fsync, rename cycles per day on a box with no dynamic DNS entry, more with entries (every save, apply and result nudges a pass). On flash storage that is wear with no information written.
- `aliasFeeds`, which the PR text says this is modelled on, saves per source when a result arrives.

### C8. Cloudflare TTL range the schema admits is wider than the provider's
- Impact: Medium (record never created). Reach: supported. Confidence: suspicion.
- Where: `schema.json` `ddnsCloudflareSettings.ttl` and `ddnsAPISettings.ttl` (1 to 86,400), `internal/ddns/api.go:86` (`max(s.TTL, 1)`).
- As I recall, Cloudflare takes 1 (automatic) or 60 to 86,400. Values 2 to 59 pass validation and would be refused at create with a 400. That is a retryable failure, repeated every 5 minutes for good.
- The same question applies to Porkbun (minimum 600, I believe), DigitalOcean (30) and Hetzner (60).
- Only a create is affected; an existing record keeps its TTL.
- To settle: each provider's documented TTL bounds.

### C9. "Once per 10 seconds per entry" limits the provider calls, not the request's own cost
- Impact: Low. Reach: hostile or a scripted client holding `configuration.write`. Confidence: sure.
- Where: `internal/engine/ddns_api.go:65-81`, `internal/engine/ddns.go:569-590`.
- `beginAudit` runs before the limit is looked at. A limited call still:
  - reads the store;
  - writes an audit row with result success;
  - answers 202 `{"ok": true}`.
- So audit storage grows at the request rate. The caller and the audit log are both told an update was asked when none was.

### C10. `asked` and `forced` are only ever added to
- Impact: Low. Reach: latent. Confidence: sure.
- Where: `internal/engine/ddns.go:583-584` (set), `:320` (`forced` deleted only when a job is published); nothing deletes from `asked`.
- An entry asked for and then deleted leaves its `asked` time for the life of the process. If it was deleted, disabled, or had no address before the next pass, its `forced` flag stays too.
- A flag left on an entry whose uplink is down fires a forced send when the uplink returns, possibly much later.
- Growth needs a create, an Update now and a delete per ID, so it is slow.

### C11. Answer caps turn a long answer into a wrong verdict
- Impact: Low. Reach: latent. Confidence: likely.
- Where: `internal/ddns/custom.go:192` (64 KiB), `internal/ddns/ddns.go:225` (1,024 bytes for a check answer).
- Custom: a 2xx answer longer than 64 KiB is matched after the cut. A `contains` or `regex` marker past the cut reads as "the answer does not match", though the update was accepted.
- Check: a JSON answer longer than 1,024 bytes is "unreadable answer".
- Neither message says the answer was cut.

### C12. In-order acks: one slow job makes finished jobs run again
- Impact: Low. Reach: supported. Confidence: suspicion.
- Where: `internal/outbound/outbound.go` (`ddnsAcks` hunk), `internal/outbound/order.go:18-30`.
- The cursor cannot pass a job that holds a slot for 3 minutes. If the session ends meanwhile (any publish error ends it, through `aliasFailed`), every job delivered after it is delivered again. Those not yet expired run a second time. The engine drops the duplicate results.
- Cost: repeated provider calls only.

### C13. The entry hash is 64 bits of the SHA-256
- Impact: Nit. Reach: latent. Confidence: sure.
- Where: `internal/config/ddns.go:328`.
- A collision would leave a changed entry's hold and published state in place. The odds are negligible.

## 2. Inventory

Obligations: 1 statement holds over the real range; 2 bound matches cost; 3 behaviour at the limit; 4 release on every exit; 5 no unbounded growth; 6 values survive representation; 7 totals account for multiplicity.

### Things acquired or kept

| # | Resource | Owner, bound, end | Verdict |
|---|---|---|---|
| R1 | Job slots (`ddnsSlots`, 4) | Per bus session; released by `defer` on every return. | 4 holds. 2, 3, 7 fail: C2. |
| R2 | Job goroutines in outbound | One per delivered job, waiting on a slot; bounded by the jobs the engine publishes (one pending per entry, at most 256, plus undelivered ones); tracked by `running`; end with `ctx`. | 4, 5 hold. A dead-deadline job runs: C2. |
| R3 | `ddnsAcks` (pending, done) | Per session; entries removed as the head finishes. | 5 holds within a session. C12. |
| R4 | HTTP clients and transports | Built per call, never closed, idle timeout 90 s. | 4 fails: C6. |
| R5 | HTTP response bodies | `defer resp.Body.Close()` in `checkOne`, `customSend`, `duckdnsSend`, `dnsapi.Call`; reads capped at 1 KiB, 64 KiB, 1 KiB and 1 MiB. | 4, 5 hold. 6 fails at the cap: C5, C11. Memory: 4 jobs at 1 MiB at most. |
| R6 | Job context | `WithDeadline(ctx, job.Expires)` with `defer cancel()`. | 4 holds. |
| R7 | RFC 2136 exchange | `dns.Client` per send, 10 s timeout, under the job's context; the library closes the socket; one TCP retry on truncation. | Holds. TTL (1 to 86,400) and port (1 to 65,535) fit `uint32` and the port range. |
| R8 | Custom success regex | Compiled per send; pattern at most 256 bytes; RE2 is linear; answer at most 64 KiB. | Holds. |
| R9 | Durable job events on the bus | Engine publishes; pruned when every consumer passed them, or at 7 days. | C3, C4. Payload is under `MaxPayload` (512 KiB): about 86 KB at the schema's maxima. |
| R10 | Durable result and notice events | Results are small (errors use 200-byte snippets). A raise is published on every failure from the third on. | Bounded per event; the rate is in C1 and C4. |
| R11 | `ddns-state.json` | One record per entry; a deleted entry's record goes once its notice clear is published (`ddns.go:324-334`), retried if the publish fails. | 5 holds. Write rate: C7. Size at most 256 entries of a few hundred bytes plus errors. |
| R12 | `told` map | Entry per configured ID; deleted with the entry's state. | Holds. |
| R13 | `asked`, `forced` maps | Never or rarely deleted. | C10. |
| R14 | Coordinator timer and goroutine | One goroutine; `timer.Stop` deferred; ends with `lifetime`; Go 1.27 timer semantics make `Reset` without a drain safe. | Holds. Lowest wait is 1 s (`max(next, time.Second)`). Hot loop: C1. |
| R15 | Coordinator mutex | Held across the store read and `/usr/bin/ip` (bounded by `commandTimeout` in `host.ReadLinks`). | Holds: status and result handling wait at most that long. |
| R16 | `ip` process per pass | Every 60 s, plus each nudge. | Holds; time-bounded. |
| R17 | Result consumer in the engine | `stopDDNS` deferred; a handler error is retried by the bus with 100 ms to 30 s backoff. | Holds. |
| R18 | Config: `ddns` collection, `ddns_changes`, secrets | 256 entries, 8 secrets each; history as every other collection; `heldSecrets` lists them, so the existing pruning sees them. | Holds by the existing mechanism. I did not trace the deletion of an entry's secrets to the end. |
| R19 | Audit rows for `ddns.update` | One per request. | C9. |
| R20 | `Failures` counter | Grows without limit; the shift is clamped (`min(max(n-1,0),6)`). | Holds. |

### Quantitative statements

| # | Statement | Verdict |
|---|---|---|
| Q1 | "at most 4 jobs at once" | True per session. C2 for what it does at the limit. |
| Q2 | "Expired jobs are skipped" | Only when expired on arrival; one that expires while waiting for a slot runs. C2. |
| Q3 | "A job with no answer within 3 minutes counts as a failure" | True, and equal to the job's own deadline, with no margin. C2. |
| Q4 | "reads ... every 60 seconds" | True (`ddnsEvery`); also on each nudge. Cost: C7. |
| Q5 | "a check is due every 5 minutes" | True between results. `LastCheck` is set when the job is built, even if its publish fails. |
| Q6 | "backoff 5 seconds, doubling to 5 minutes" | Recomputed: 5, 10, 20, 40, 80, 160, 300 s (320 capped). Holds for any failure count. |
| Q7 | "notice after 3 failures in a row or at once on a stop answer" | Holds. It is raised again on every later failure. |
| Q8 | "limited to once per 10 seconds per entry" | Holds for the forced job. C9 for the rest; the limit is lost at an engine restart. |
| Q9 | "a restart sends nothing already published" | Holds from the state file. Not examined further. |
| Q10 | `forceAfter` 1 to 90 days | No overflow. C1. |
| Q11 | TTL 1 to 86,400 | C8. |
| Q12 | Answer caps 64 KiB, 1 KiB, 1 MiB | C5, C11. |
| Q13 | HTTP 30 s per request, dial 10 s | Per request, not per job. The job's deadline is the only total bound. |
| Q14 | Schema: 256 entries, 16 headers of 1,024, body 4,096, URL 2,048, 8 secrets | Job size stays under the bus's payload limit. |
| Q15 | IPv6 pick "longest valid lifetime first" | `uint32`; forever is 4,294,967,295; no truncation. |

## 3. Outside my lens

- `internal/engine/ddns.go:272-273`: the host address copies the interface ID over the low 64 bits; the PR text says it is ORed in.
- `internal/engine/ddns.go:320`: `forced` is cleared when the job is published, so an Update now whose job is lost is not repeated as forced.
- `internal/engine/ddns.go:448-450`: `LastCheck` moves even when the job's publish fails, so the check waits another 5 minutes.
- `internal/ddns/custom.go:108`: a combined request with one family waiting for an address expands that family's placeholder to an empty string and still sends.
- `internal/config/ddns.go:316-318`: the entry hash does not cover the segment or the link the entry names, so re-pointing a segment keeps a hold.
- `internal/ddns/rfc2136.go`: the server is reached with no public-only guard and no flag; the comment says this is intended.
- `internal/outbound/ddns.go:27-29`: the source-address binding does not pin the uplink without source routing (the code marks it as a shortcut).

## Not checked

- Nothing was executed; C1 and C2 are from reading only.
- The web and CLI parts, the OpenAPI file, man pages and the audit migration (no resource content found in the diff stat; not read line by line).
- `internal/config/views.go`, `canonical.go` and the full `schema.json` beyond the bounds listed.
- Whether deleting an entry removes its stored secrets (R18).
- Provider facts behind C5 and C8 (no network in this replay).
- The bus's delivery window (how many unacked jobs it hands a consumer at once), which sets the real ceiling of R2.
