# andaru#286 — lens: state consistency and data integrity

Discovery stage. Everything below comes from reading the code; nothing was run. Paths are relative to the checkout.
"engine/ddns.go" means `internal/engine/ddns.go`.

## 1. Candidates

### C1. `forceAfter` refresh never ends on the four DNS API providers: tight update loop
- Impact **High**, reach **supported** (`forceAfter` set, provider cloudflare / hetzner / digitalocean / porkbun), **sure** (by reading).
- `internal/engine/ddns.go:419-420` (stale → `Due`), `:505-507` (`PublishedAt` moves only when `!Unchanged`), `:524` (nudge); `internal/ddns/api.go:74-76`, `:132-133`, `:168-171`, `:224-227` (record already holds the address → `Unchanged`).
- Scenario: entry with `forceAfter: N`, address stable for N days. `job` marks the family `Due` because `now - PublishedAt >= N days`. The provider finds the record already holds the address and answers `OK, Unchanged`. `handle` keeps the old `PublishedAt` (it is not zero), clears failures, saves, nudges. The next `schedule` finds the family still stale and publishes again at once. There is no backoff, because every result is a success.
- Outcome: one job per provider round trip, forever: 2-3 provider API calls each, a durable bus event carrying the credentials each, a state-file fsync each. Provider rate limits or bans follow. It stops only when the address changes.
- Same loop for a `check` source: `Run` (`internal/ddns/ddns.go:178`) sends when `Due`, the provider answers `Unchanged`.
- `TestDDNSForceAfter` answers with `OK` and no `Unchanged`, so it does not see it. Custom, DuckDNS and RFC 2136 never answer `Unchanged`, so they are not affected.

### C2. Custom provider sends an empty address for a published family that has no address at that moment
- Impact **High** (wrong data sent to the provider), reach **supported** (Custom, dual-stack, template naming both families), **likely**.
- `internal/ddns/custom.go:106-114`, `:128-141`; `internal/engine/ddns.go:416-418`, `:428-430`; `internal/ddns/ddns.go:173-177`.
- A family is left out of the job when it is waiting (uplink down, no IPv6 address yet, no prefix yet), and out of `all` when its check fails or has not seen an address yet. `customSend` fills `values` from `all` only, so `{ipv4}` or `{ipv6}` of the missing family expands to `""`, and the request is still sent.
- Scenario: `requests: combined`, URL `…?ip={ipv4}&ip6={ipv6}`. At boot IPv4 comes up first and IPv6 has no address yet. The request goes out as `ip=1.2.3.4&ip6=`. Depending on the provider this clears the AAAA record, sets it from the request's source, or is refused. The same happens later when one uplink drops and the other family's address changes.
- `CheckCustom` allows `{ipv4}`/`{ipv6}` in `perFamily` mode too, so a per-family template naming the other family has the same hole.
- The outcome is recorded for the present family only, so the engine reports success.

### C3. An entry edit while a job is pending puts two jobs for one entry in flight, with no order between them
- Impact **High** if it happens (stale record with the engine believing otherwise), reach **supported** but narrow, **suspicion**.
- `internal/engine/ddns.go:294-298` (hash change replaces the state, `Pending` included), `:471` (the old job's result is dropped); `internal/outbound/outbound.go` (`ddnsSlots`, 4 jobs at once, no per-entry order).
- Scenario: job 1 (address A) is slow at the provider. The address changes to B and the operator saves any edit to the entry (C8 shows how small an edit resets it). State is reset, so job 2 (address B) is published while job 1 still runs. Job 2 finishes first, job 1 lands last. The provider holds A, the engine holds `Published = B` and dropped job 1's result. Nothing corrects it until the next address change or `forceAfter`.
- Related, same root: a job already published still runs after its entry is disabled or deleted.
- Settle: an outbound test with two jobs for one entry where the first blocks.

### C4. Entry topology is read from the saved head, addresses from the live kernel
- Impact **Medium**, reach **supported** (saved changes not yet applied, or abandoned), **likely**.
- `internal/config/ddns.go:283-310` (`Store.DDNS` reads the saved head: link ID, kind, MAC, `Static64`, `Delegated`); `internal/engine/socket_linux.go` (`newDDNSCoordinator(stateDir, events, store.DDNS)`); compare `savedAndLive` in `internal/engine/aliasfeeds.go:116`, which the coordinator is said to be modelled on.
- The PR states that entries take effect when saved. That is sound for the entry's own fields. But the segment's link and /64 are also taken from the saved head, while the kernel shows the applied generation.
- Scenario A: the operator changes a LAN segment's static /64 and saves without applying. Within a minute the host source publishes an AAAA in a prefix that is not on the LAN, and may never be if the save is reverted (obligation 2).
- Scenario B: the saved head moves a WAN segment to a new VLAN link not yet applied. `render.KernelName` names an interface that does not exist, the family shows "the uplink is down", and updates stop until the apply.

### C5. The notification is delivered again on every failure from the third on
- Impact **Medium** (contained: notification spam), reach **default** for any entry that keeps failing, **likely**.
- `internal/engine/ddns.go:535-537`, `:549` (detail holds the failure count); `internal/notify/notify.go:363-368` (a raise whose detail differs is a change), `:281` (`return change, change` → send).
- `failed` raises on every failure once `Failures >= 3`. The detail text changes each time ("The last 4 updates failed…"), so the layer treats it as a changed notification and sends it to the channels again. With the 5-minute backoff ceiling that is one e-mail or push every 5 minutes while a provider is down.
- Settle: check what `send == true` does for an already active key in `deliverNotifications`.

### C6. IPv6 pick by "longest valid lifetime" can alternate between two stable addresses
- Impact **Medium**, reach **supported** (uplink with two stable global addresses, such as SLAAC and DHCPv6 IA_NA), **suspicion**.
- `internal/engine/ddns.go:241`.
- Valid lifetimes count down and are refreshed at different moments (each RA; each DHCPv6 renewal). When the two ranges overlap, the longer one changes over time without any address changing. Each flip is a real provider update. The same set of addresses gives different results depending on when it is read (obligation 5).
- Settle: lifetimes of both addresses over a renewal cycle on a dual-mode uplink.

### C7. A job that times out leaves a failure count nothing may ever clear
- Impact **Low/Medium**, reach **supported**, **likely**.
- `internal/engine/ddns.go:383-390` (`failed` is called without marking any family `failed`), `:420` (retry needs `Failures > 0 && Result == "failed"`), `:320` (`forced` is deleted at publish, before any answer).
- After a timeout, a family is retried only if it is due on its own (address differs from published, or stale). Cases where nothing is due again:
  - Update now on an up-to-date entry: the request is lost, `Failures` stays 1, `nextTry` lies in the past, no retry.
  - A check source: the retry waits for the next 5-minute check, not for the backoff.
  - Three timeouts with the address back at the published one: the notification stays raised with nothing left to clear it.
- `GET /status/ddns` then shows `failures > 0` beside families whose `result` is `published`.

### C8. Any edit of the entry discards its whole state, including a rename
- Impact **Low**, reach **default**, **sure**.
- `internal/config/ddns.go:316-318` (the hash covers the whole stored entry: name, description, `enabled`, `forceAfter`); `internal/engine/ddns.go:294-298`.
- Renaming an entry, or disabling and enabling it, forgets `Published`, `PublishedAt`, the backoff, the hold and the pending job. It sends again and restarts the `forceAfter` clock. It also clears a stop answer's hold without any credential or host change. This weakens "a restart sends nothing already published" and is the trigger of C3.
- The reset does not clear the notification (`told` and the notify layer keep it), so a notice saying "The last 5 updates failed" stays beside a state that counts 0.
- Race: `handle` can take the mutex before the `schedule` that follows a save. It then applies the old job's result to the old state using the new entry, and can raise "the provider refused" for a configuration already replaced (`:476-484`, no hash check).

### C9. Names with several records of one type: three different behaviours
- Impact **Medium**, reach **supported**, **likely**.
- `internal/ddns/api.go:73-85` (Cloudflare), `:168-180` (DigitalOcean), `:132-139` (Hetzner), `internal/ddns/rfc2136.go:73-74`.
- Cloudflare and DigitalOcean: if any record holds the address the answer is `Unchanged` and the others keep stale addresses; otherwise only the first record is patched. Hetzner and RFC 2136 replace the whole set with one record, deleting the others. Porkbun edits all by name and type.
- Scenario: two A records left by a previous updater. After Andaru's update the name resolves to the new and the old address, and the engine reports `published`.

### C10. A retried check sends to the provider even when the address did not change
- Impact **Low**, reach **default** for check sources, **likely**.
- `internal/engine/ddns.go:420`; `internal/ddns/ddns.go:178`.
- A check-service failure marks the family `failed`. The retry has `Due` set for that reason, so `Run` sends the checked address although it equals `Last`. One transient check failure causes one needless provider update (and feeds C1 on API providers only once, since failures reset).

### C11. `LastCheck` and `Local` are advanced before the job is known to be published
- Impact **Low**, reach **latent** (bus publish fails), **likely**.
- `internal/engine/ddns.go:448-450` (`job` sets `LastCheck`), `:316-318` (publish error → `continue`), `:361-366` (`observe` consumes the "local address changed" signal).
- If the publish fails, the check is not asked for 5 minutes although no job went out, and the signal that the uplink's address changed is already spent.

### C12. Persisted wall-clock times are trusted after the clock steps back
- Impact **Medium** if it happens, reach **latent/supported** (box without RTC, wrong clock corrected), **suspicion**.
- `internal/engine/ddns.go:384-385`, `:398`, `:426`, `:419`.
- `PendingUntil`, `NextTry`, `LastCheck` and `PublishedAt` are wall-clock values in the state file with no upper clamp. If they were written while the clock ran ahead, then after the correction: the entry shows "updating" and sends nothing until `PendingUntil`; no retry until `NextTry`; `now.Sub(LastCheck)` is negative so checks stop; `forceAfter` is delayed.

### C13. Success of one family clears the entry's failure state while the other family is still failed
- Impact **Low**, reach **supported**, **suspicion**.
- `internal/engine/ddns.go:516-522`.
- IPv6 fails (`Result: failed`, `Failures: 1`), then loses its address (waiting, left out of jobs). IPv4 changes and succeeds: `Failures = 0`, the notification is cleared. IPv6 keeps `Result: failed`, but its retry condition needs `Failures > 0`. When its address returns it is retried only if it differs from `Published` or is stale.

### C14. State file is rewritten and synced on every schedule, and saved only after the whole loop
- Impact **Low**, reach **default**, **sure**.
- `internal/engine/ddns.go:335`; `writeFileAtomic` syncs (`internal/engine/fleet_secrets.go:180`).
- Every schedule (at least once a minute, plus every nudge) writes and fsyncs the file even when nothing changed: flash wear on an appliance.
- The durable job is published inside the loop and `Pending` reaches the disk only after it. A crash in between leaves a job the restarted engine does not know, so it publishes a second one for the same entry (duplicate update, and the C3 ordering question).

### C15. A lost "clear" is never repeated for a healthy entry
- Impact **Low**, reach **latent**, **likely**.
- `internal/engine/ddns.go:521`, `:559-563`.
- The clear is published only inside `handle` on a success. If that publish fails, `told` is dropped, and `schedule` re-asserts the notification state only for disabled and deleted entries. The notice stays until the next success, which may be days away.

### C16. `forced` survives without limit
- Impact **Low**, reach **supported**, **likely**.
- `internal/engine/ddns.go:320`, `:584`.
- Update now on an entry whose families are all waiting, or which has an unresolved secret, answers 202 and stays armed. The forced send fires whenever the entry next becomes sendable, possibly hours later. Entries deleted in between keep their key in `forced` and `asked` for the life of the process.

### C17. A failed outcome with an empty error counts as a success
- Impact **Nit/Low**, reach **latent**, **sure**.
- `internal/engine/ddns.go:510`, `:516`. `cmp.Or(failure, "")` stays empty, so the entry is logged "updated", failures reset and the notification cleared, while the family shows `failed`. No provider returns that today.

### C18. Unresolved-secret paths use the entry ID where the rest of the code uses the index
- Impact **Nit**, **sure**. `internal/config/ddns.go:321` (`/ddns/<id>/secrets/x`) against `internal/config/secrets.go` (`/ddns/<index>/secrets/x`). Only `len(Unresolved)` is read today.

## 2. Inventory

| # | Holder | Source of truth | How the source changes | How the holder learns | Verdict per obligation |
|---|---|---|---|---|---|
| I1 | `ddns-state.json` entry record, keyed by entry ID, guarded by `Hash` | saved config head and secret versions | save, replace, delete, restore, secret set | 60 s poll, nudge on save and apply; hash compare | O1: reacts to changes that do not matter (C8). O2: reverted saves handled by hash for the entry itself; not for topology (C4). O3: publish before save (C14). O6: ID plus hash; hash omits topology but addresses cover it. Holds otherwise: deterministic `json.Marshal`, version bumps only when the value differs (`changes.go` `old.Value != set`). |
| I2 | `Published` / `PublishedAt` per family | the provider's record | this engine; other updaters; manual edits; a late old job | result events only | O1: external changes seen only through `forceAfter` (by design). `Unchanged` does not advance `PublishedAt` (C1). O4/O5: late job overwrites (C3); multi-record names (C9). |
| I3 | `Current`, `Waiting`, `Local` | kernel addresses (`host.ReadLinks`), prefix view file | DHCP, RA, PD, link up/down, apply | 60 s poll, nudge on apply | O1 holds for interface and host sources (re-read each schedule). O5: IPv6 pick depends on lifetimes (C6). `Local` consumed early (C11). Link mapping matches `fleet_local.go:181-195`. |
| I4 | `Pending` / `PendingUntil` | job in the bus log and in andaru-outbound | result, expiry, entry edit | result consumer, expiry check in `due` | O2: reset on edit orphans a running job (C3). O3: crash window (C14). Clock (C12). Holds: result matched by job ID; durable result consumer survives a restart; `load` runs in `handle`. |
| I5 | `Failures`, `NextTry`, `Held` | history of results | results, timeouts, Update now, hash change | `handle`, `due`, `updateNow` | O1: timeouts and partial successes leave them wrong (C7, C13). `Held` cleared by any edit (C8). |
| I6 | `LastCheck` | time of the last check job | `job`, `observe` | in place | Set before publish succeeds (C11); retry forces a send (C10); clock (C12). |
| I7 | `forced`, `asked` (memory) | operator's Update now | API call | in place | Not persisted (a restart drops a pending request: acceptable). Never expired (C16). Lost on timeout (C7). |
| I8 | `told` (memory) and the notify layer's `ddns/<id>` row | failure state in I5 | failures, success, disable, delete, hash reset | `tell` | Re-raise with changed detail (C5). Lost clear (C15). Not cleared on reset (C8). Deleted entries: holds, state is kept until the clear is published. |
| I9 | Job payload on `ddns-update/<id>` (settings, secrets, addresses) | entry and addresses at publish time | entry edit, address change, secret rotation | never; bounded by `Expires` (3 min) | Expiry holds for execution (`handleDDNS` checks it and uses it as deadline). The stored copy of the secrets is another matter: see Outside my lens. Missing family → empty placeholder (C2). |
| I10 | Result on `ddns-result/<id>` | provider answers | — | durable consumer | Holds: matched by request ID, stale ones dropped. Empty error (C17). |
| I11 | Provider record read-modify-write (`api.go`) | provider | other writers between GET and PATCH | re-read each update | TTL, proxied flag kept: holds for Cloudflare (PATCH content only), Porkbun (TTL passed back), DigitalOcean. Multi-record (C9). Porkbun `notes`/`prio` on edit: unexamined. |
| I12 | `DDNSEntry.Hash` | entry JSON plus each secret's name and version | any write | recomputed on each read | Holds: value never hashed; a secret shared by two entries changes both hashes. Covers too much (C8). |
| I13 | Entry `secrets` map and the `{}` keep rule (`prepareDDNS`) | secret store | writes, restore | `before[key]` | Holds on replace: `{}` copies the stored reference with its unresolved mark; a create with `{}` is refused. Removal of the store's value when a name is dropped: unexamined. |
| I14 | Audit layout v5 CHECK list | `Action` constants | new action | migration rebuild | Holds as far as read: constant, rule, target check, DDL and the migration test all carry `ddns.update`. |
| I15 | outbound `ddnsAcks`, consumer cursor | bus log | deliveries, session end | per session | Holds: acked in order; a job not acked is delivered again and skipped once expired. |
| I16 | Collection registries (collections, ID prefixes, change table, schema map, `safePointer` fields, views, canonical sort, `realized`) | one new collection | — | — | All sites found carry `ddns`. `realized` drops it, matching "no apply". Custom secret names are not in `safePointer`'s list: unexamined effect on error paths. |
| I17 | `openapi.json`, `schema.json`, `help.go`, man pages, `core-api.md` | the code | — | regenerated | Unexamined. |

## 3. Outside my lens

- Security: jobs are published durable with `Secrets` inside, so credentials sit in the bus's SQLite log until pruned, and outlive a rotation or removal. ACME avoids this on purpose (`internal/outbound/outbound.go:132`); notification deliveries do not.
- Security: `redact` skips secrets shorter than 3 bytes, and does not cover encoded forms (URL-escaped, base64 of basic auth).
- Correctness: IPv4 `interface` source publishes the first global-scope address even when it is private (RFC 1918, CGNAT); only IPv6 filters private ones.
- Concurrency: `schedule` holds the mutex across the store read, the link read and bus publishes, blocking the status route and the result consumer.
- Correctness: `updateNow` answers 202 and audits success when the 10-second limit swallowed the request.
- Correctness: the outbound slot wait is not bounded by the job's expiry; a job can get its slot after expiry and fail at once.

## 4. Not checked

- Nothing was run.
- `openapi.json`, `schema.json` (beyond `forceAfter` and the `secrets` shape), CLI, help text, man pages, docs.
- `internal/dnsapi` against the removed ACME code, line by line.
- Backup, restore and factory reset: whether `ddns-state.json` is kept or wiped, and how restored entries with unresolved secrets behave end to end.
- Pruning of a secret's stored value when a replace drops its name.
- Provider API semantics beyond what the code shows (Porkbun edit fields, Hetzner `set_records` and TTL).
- The tests, except `TestDDNSForceAfter`.
