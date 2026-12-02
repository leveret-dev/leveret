# andaru#286 — lens: local logic (discovery stage)

Method: read the PR body and every production file of the diff, plus the other side where the lens needed it
(`fleet_local.go`, `render/resolve.go`, `generation/prefixview.go`, `host/links_linux.go`, `outbound/order.go`,
`config/upnp.go`, base `internal/acme/dns.go`). Nothing was run. `miekg/dns` is not in the local module cache, so
the two candidates that depend on its internals (C2, C6) rest on my memory of the library.

## 1. Candidates

| # | Impact | Reach | Sure? | Where | What is wrong |
|---|--------|-------|-------|-------|---------------|
| C1 | High | supported | sure (by reading) | `internal/engine/ddns.go:419-420`, `:505-507` | `forceAfter` + a provider that answers "unchanged" = endless job loop with no backoff |
| C2 | High | latent | likely | `internal/ddns/rfc2136.go:412-420` | The TCP retry after a truncated answer is sent without TSIG |
| C3 | Medium/High | supported | sure (by reading) | `internal/ddns/custom.go:107-110`, `:128-141`; `internal/engine/ddns.go:416` | Custom template sends an empty `{ipv4}`/`{ipv6}` when that published family has no address now |
| C4 | Medium | supported | likely | `internal/ddns/rfc2136.go:422-423` | `dns.ErrTime` (clock skew) is a stop answer: entry held until edited |
| C5 | Medium | default | sure (by reading) | `internal/engine/ddns.go:383-390`, `:420` | A job that times out is not retried unless something else makes the family due; `Failures` stays > 0 |
| C6 | Medium | supported | suspicion | `internal/config/ddns.go:237`, `internal/ddns/rfc2136.go:398,414` | TSIG key name accepted in mixed case, used un-lowercased as the `TsigSecret` map key |
| C7 | Medium | supported | likely | `internal/engine/ddns.go:516-522` | One family's success clears `Failures` and the notice while the other family is still `failed` and absent from the job |
| C8 | Medium | supported | suspicion | `internal/engine/ddns.go:241-243` | IPv6 pick by "longest valid lifetime" can flip between two stable addresses |
| C9 | Medium | hostile/supported | likely | `internal/ddns/ddns.go:263-270` | `redact` misses overlapping secrets, encoded forms, and a secret cut by `snippet` |
| C10 | Low | default | sure (by reading) | `internal/engine/ddns.go:580-582`, `internal/engine/ddns_api.go:70-82` | Update now inside the 10 s limit answers 202 and audits success, and does nothing |
| C11 | Low | supported | sure (by reading) | `internal/engine/ddns.go:448-450`, `:316-319` | `LastCheck` is set before the job is published; a failed publish skips the check for 5 minutes |
| C12 | Low | supported | likely | `internal/engine/ddns.go:294-298`, `:541-565` | A changed entry resets its state but not its raised notice |
| C13 | Low | supported | likely | `internal/engine/ddns.go:584`, `:380-382`, `:308-311` | `forced` stays set while the entry cannot send; the forced update fires much later |
| C14 | Low | supported | likely | `internal/ddns/custom.go:153-164`, `:172-179` | Body and header escaping: only JSON bodies are escaped; `Host`/duplicate-case headers behave unexpectedly |
| C15 | Low | supported | suspicion | `internal/ddns/api.go:73-85`, `:168-180` | Several records of one name and type: "unchanged" when any one matches, only the first is updated |
| C16 | Low | supported | suspicion | `internal/engine/ddns.go:230-243`, `internal/host/links_linux.go:72-74` | Tentative / DAD-failed IPv6 addresses are eligible |
| C17 | Low | supported | suspicion | `internal/ddns/api.go:86` | Cloudflare create with `ttl` 2..59 (schema allows 1..86400) |
| C18 | Nit | supported | sure | `internal/ddns/custom.go:71`, `:81` | JSON pointer of a header problem not escaped; runtime regex can fail to compile after passing the check |

### C1 — forceAfter loops forever on providers that report "unchanged"
- **Scenario:** entry with `forceAfter: N` on Cloudflare, Hetzner, DigitalOcean or Porkbun; the address has not
  changed for N days. `job()` computes `stale` (`:419`) and sets `Due`. `Run` sends the family to the provider
  (`ddns.go:178`). The provider finds the record already holds the address and returns
  `Outcome{OK: true, Unchanged: true}` (`api.go:75`, `:133`, `:170`, `:226`). `handle` updates `PublishedAt` only
  `if !o.o.Unchanged || fs.PublishedAt.IsZero()` (`:505`), so it stays N days old. Success clears `NextTry`
  (`:519`), `handle` calls `c.nudge()` (`:524`), `schedule` runs at once, `stale` is still true, a new job goes out.
- **Wrong outcome:** an uninterrupted loop of jobs, each two or three provider API calls, as fast as the bus round
  trip, until the address changes or the entry is edited. Likely rate limiting or a token ban; `ddns-state.json`
  rewritten every round.
- **Reasoning:** the same holds for an IPv4 check source (`Due` skips the check's own unchanged path). Custom,
  DuckDNS and RFC 2136 never return `Unchanged` from `Update`, so they are not affected. `TestDDNSForceAfter`
  stops before answering the forced job.

### C2 — RFC 2136 TCP fallback goes out unsigned
- **Scenario:** the server answers the UDP UPDATE with TC set. The code reuses `m` for a TCP exchange (`:418-419`).
- **Reasoning:** as I remember `miekg/dns`, `TsigGenerateWithProvider` removes the TSIG RR from the message it
  signs (`m.Extra = m.Extra[0:len(m.Extra)-1]`) and appends it only to the packed bytes. After the first
  `ExchangeContext`, `m.IsTsig()` is nil, so `Conn.WriteMsg` packs the second request unsigned.
- **Wrong outcome:** the server answers REFUSED or NOTAUTH, which `:431` treats as a stop answer: the entry is held
  until its hash changes, for a transient condition. The unsigned reply also skips verification.
- **To settle:** a test server that truncates the UDP answer and requires TSIG on TCP; or read `tsig.go` of v1.1.73.
  Fix shape: call `m.SetTsig` again before the retry.

### C3 — Custom placeholders expand to nothing when a published family has no address
- **Scenario:** Custom entry publishing both families, `requests: combined`,
  `url: https://p.example/update?a={ipv4}&aaaa={ipv6}`. The IPv6 uplink has no address yet (boot, lost prefix),
  so `fs.Waiting != ""` and `job()` leaves `job.IPv6` nil (`engine/ddns.go:416`). Same when the IPv4 check fails in
  `Run` (`ddns.go:173-176`): that family never reaches `all`.
- **Wrong outcome:** `customSend` builds `values` from `all` only (`custom.go:128-131`); a missing key expands to
  `""` (`:139`). The request is sent with `aaaa=`. Depending on the provider this clears the AAAA record, sets it
  from the request's source, or is rejected. The outcome is recorded as OK for IPv4.
- **Also perFamily:** a template that names `{ipv4}` or `{ipv6}` explicitly gets the same empty value in the other
  family's request. `CheckCustom` only checks that the family is published, not that it has an address at send time.
- **Reasoning:** DuckDNS handles this case on purpose (omits the parameter); Custom has no equivalent guard.

### C4 — a clock error is treated as a permanent refusal
- **Scenario:** the box's clock is wrong (no RTC, before time sync) or the server's is. The reply's TSIG time is
  outside the fudge: `dns.ErrTime`. `:422` maps it to `Stop: true`.
- **Wrong outcome:** `st.Held`; the entry is not tried again until it is edited or Update now is used, and the
  notice is raised at once, although the next try minutes later would succeed. A server-side BADTIME probably
  arrives as NOTAUTH (`:431`), with the same result.
- **To settle:** confirm which error `miekg/dns` returns for a reply outside the fudge window.

### C5 — a job that gets no answer is not retried
- **Scenario A (Update now):** operator asks for an update; the job is published and `forced` is deleted (`:320`).
  andaru-outbound is down or skips the job as expired. After 3 minutes `due()` calls `c.failed` (`:389`). Then
  `job()`: `force` is false, `fs.Result` is still `published` from the earlier success, so
  `st.Failures > 0 && fs.Result == "failed"` is false, and `Current == Published`. `send` is false.
- **Wrong outcome:** the requested update is silently dropped. `Failures` stays 1 and `NextTry` stays in the past
  in the status until some later success; the count carries into the next unrelated failure series, so the notice
  comes one failure early.
- **Scenario B (check source):** the timed-out job was a check; `LastCheck` was set when the job was built, so the
  next check waits out the rest of the 5 minutes instead of the backoff. Minor.
- **Reasoning:** the timeout path sets no family to `failed`, unlike `handle` (`:509`). A changed interface address
  or a passed `forceAfter` is still retried, because those conditions stay true.

### C6 — TSIG key name case
- **Scenario:** `keyName: "DDNS-Key.example."`. Validation lowercases before matching (`config/ddns.go:237`) so it
  is accepted; the stored value keeps its case. `rfc2136Send` uses `dns.Fqdn(s.KeyName)` as the `TsigSecret` map
  key (`:398`, `:414`).
- **Reasoning:** `miekg/dns` documents that `TsigSecret` keys must be canonical (lowercase FQDN); the reply is
  looked up by the name on the wire. A server that answers with the key name in lowercase gives `dns.ErrSecret`,
  which `:422` turns into a stop answer, although the update was applied.
- **To settle:** test against the in-process server with a mixed-case key name and a lowercased reply name.

### C7 — success of one family hides the other family's failure
- **Scenario:** IPv4 fails (`Result: failed`, `Failures` 1..n, notice possibly raised). Next round the IPv4 uplink
  is down, so `fs.Waiting != ""` and the family is left out of the job (`:416`); IPv6 is due and succeeds.
  `handle`: `failure == ""`, so `Failures, NextTry, Held = 0` and the notice is cleared (`:519-521`).
- **Wrong outcome:** IPv4 still shows `failed`, the entry shows no failures and no notice. When the uplink returns,
  `Due` from `Failures > 0 && fs.Result == "failed"` is false; the family is resent only if its address differs
  from `Published`. A failed `forceAfter` or forced resend of an unchanged address is lost.

### C8 — IPv6 address pick can flap
- **Scenario:** an uplink holds two stable global addresses whose lifetimes are refreshed by different RAs (two
  routers, or renumbering with both prefixes still valid). `ValidLifetime` counts down between refreshes, so the
  most recently refreshed address has the larger value (`:241`).
- **Wrong outcome:** `own()` alternates between the two as the RAs alternate; each flip is a changed address and a
  provider update.
- **To settle:** two addresses with staggered `valid_life_time` values across two reads.

### C9 — redaction gaps
- **Overlap:** secrets `abc` and `abcdef`; map order is random. If `abc` is replaced first, the text keeps `def`.
  Replacing longest first fixes it.
- **Encoded forms:** a Custom provider that echoes the request (URL-escaped token, JSON-escaped body, the Basic
  header's base64) in its error body passes through `snippet` and `redact` unredacted when the secret holds a
  character the encoding changes. The text reaches the engine state, the status API and the notification.
- **Cut by `snippet`:** `snippet` truncates at 200 bytes before `redact` runs, so a secret that straddles the cut
  leaves its first bytes in the text.
- Secrets shorter than 3 bytes are never redacted (by design, stated in code).

### C10 — Update now inside the limit reports success
`updateNow` returns `(true, nil)` when asked again within 10 s (`:580-582`); the handler answers 202
`{"ok":true}` and records `ddns.update` as a success. The caller cannot tell the request was ignored. Usually the
earlier ask covers it, but not when that ask's job already completed (a fast failure followed by a second click).

### C11 — a failed publish costs the check 5 minutes
`job()` sets `st.LastCheck = now` (`:449`) before `c.publish` (`:314`). If publishing fails, the next rounds see
"between checks", and with `fs.Current == ""` the family is skipped (`:428-430`), so nothing is sent for 5 minutes.

### C12 — a raised notice survives the entry's change
A held or failing entry is edited: the state is replaced (`:296`), `Failures` and `Held` are gone, but the notice
`ddns/<id>` stays until a success. If the new configuration is waiting (no address, unresolved secret) it stays
"failing" with the old answer indefinitely. Disabling the entry does clear it (`:300`).

### C13 — `forced` outlives the moment
`updateNow` sets `forced[id]`; it is deleted only when a job is published (`:320`). With unresolved secrets
(`due` returns early, `:380`) or every family waiting (`job` returns `send == false`), the flag stays and the
forced resend happens whenever the entry can next send, possibly hours later. A changed hash does not clear it.

### C14 — Custom escaping and headers
- A body is escaped only for JSON content types; an `application/x-www-form-urlencoded` body gets raw values, so
  a secret holding `&`, `=`, `+` or `%` corrupts the form. The PR says each template is "escaped for its context".
- URL placeholders in the path are escaped with `url.QueryEscape` (space becomes `+`).
- A `Host` header set through `req.Header.Set` is ignored by `net/http`; two header keys differing only in case
  (`X-Key`, `x-key`) pass the schema and one wins at random; the same randomness picks the `Content-Type`.
- At runtime a body is sent with GET if the stored settings have one (the check refuses it at save only).

### C15 — several records of one name and type
Cloudflare, DigitalOcean, Porkbun: with two A records, one equal to the address, the answer is "unchanged" and the
stale record stays; otherwise only `found[0]` is updated (Porkbun's `editByNameType` rewrites all). Hetzner
replaces the whole RRset. Inconsistent between providers.

### C16 — tentative addresses
`own()` skips temporary and deprecated addresses but not `tentative` or `dadfailed` ones, which `ip -j addr`
also reports with scope global. An address that then fails DAD would be published.

### C17 — Cloudflare TTL
`"ttl": max(s.TTL, 1)`: values 2..59 pass the schema and Cloudflare refuses them (400, not a stop answer), so the
create fails forever with backoff and a notice.

### C18 — nits
- `"/headers/"+name` is not JSON-pointer escaped (header names are `[A-Za-z0-9-]`, so harmless today).
- `CheckCustom` compiles the regex with placeholders replaced by `x`; at runtime they are replaced by a quoted
  value. `[a-{ip}]` passes the check and fails at runtime with "the success regex does not compile".

## 2. Inventory

Obligations: O1 boundaries, O2 decision points, O3 unexpected input, O4 work not lost within the operation,
O5 equivalence with the replaced function.

### `internal/ddns`
| Function | O1 | O2 | O3 | O4 | O5 |
|---|---|---|---|---|---|
| `Run` (`ddns.go:143`) | ok: nil targets, unknown provider, empty `due` handled | ok: `Due \|\| check && a != Last` | **C3** (family missing from `all`) | ok: `set` after `Update` overwrites the check's "unchanged" only with the provider's own outcome | new |
| `familyOf` | ok: rejects 4-in-6 and zoned | ok | ok | – | new |
| `check` / `checkOne` | ok: 1024-byte limit, non-200, JSON or text | ok | ok: non-public and wrong-family answers refused | ok: errors joined | new |
| `unwrapURL` | ok | ok | ok | – | same as `Call`'s inline code |
| `redact` | `len(v) >= 3` by design | – | **C9** | – | new |
| `snippet` | ok: cut at 200 bytes then `ToValidUTF8` | ok | **C9** (cut before redact) | – | new |
| `names`, `recordType`, `each`, `failed` | ok: apex gives `[host]` | ok | ok | ok | new |
| `Net.endpoint` | ok | ok | ok | – | new |
| `CheckCustom` | ok | ok: last problem per path wins | **C18** | – | new |
| `custom.Update` | ok | ok | **C3**; combined marks non-due families with the request's outcome (intended) | ok | new |
| `customSend` | ok: 2xx range, both matchers must hold | ok | **C3**, **C14** | ok | new |
| `apiSettings`, `refused`, `apiFailed`, `noZone`, `zoneErr`, `cmpErr`, `same`, `relativeOr` | ok | ok: `zoneErr` matches `status 401/403`, the exact text `Call` produces | ok | – | new |
| `cloudflare.Update` | **C17** | ok | **C15** | ok | new |
| `hetzner.Update` | ok: 404 creates, one equal record is unchanged | ok: 404 tested before `err` | **C15** | ok | new |
| `digitalocean.Update` | ok | ok | **C15** | ok | new |
| `porkbun.Update` | ok: TTL kept, `"600"` default | ok | **C15** | ok | new |
| `duckdns.Update` / `duckdnsSend` | ok | ok: OK, KO (stop), other | ok: missing family omitted | ok | new |
| `rfc2136.Update` / `rfc2136Send` | ok: port and TTL defaults; schema bounds both | **C4**, **C6** | ok | **C2** | new |

### `internal/dnsapi` (moved from `internal/acme/dns.go`)
| Function | Verdict |
|---|---|
| `Client`, `PublicOnly`, `Public`, `nonPublicPrefixes` | O5 ok: same body; ACME passes the same condition `(webhook \|\| acme-dns) && !AllowPrivateIP` |
| `Call` | O5 ok: identical statements |
| `Zones`, `Relative`, `Bearer`, `PorkbunKeys` | O5 ok: identical |
| `CloudflareZone`, `HetznerZone`, `DigitalOceanDomain`, `PorkbunDomain` | O5 ok: same loop, same skip statuses, same error prefixes; ACME still passes `zones(fqdn)`; DDNS passes `names(host)` (host first), which each lookup tolerates (empty list, 404, 400) |

### `internal/engine/ddns.go`
| Function | O1 | O2 | O3 | O4 |
|---|---|---|---|---|
| `ddnsBackoff` | ok: 5 s, doubling, capped at 5 min from n=7 | – | ok: n ≤ 0 gives 5 s | – |
| `load` / `save` | ok: missing file, bad JSON, null `entries`, null entry | ok | ok | ok |
| `read` | ok: only /64 kept | ok | several WANs for one segment: last wins (noted, not a candidate) | – |
| `link` | – | O5 vs `fleet_local.go`: same rule; `host.ParseLinks` already falls back to the link address | ok | – |
| `own` | ok | ok | **C8**, **C16** | – |
| `host` | ok: low 64 bits replaced | ok; when links do not read, the reason says "no prefix yet" (Low, not listed) | ok | – |
| `schedule` | ok: `max(next, 1 s)` | ok | **C12** | **C11** |
| `observe` | ok | ok: check source keeps `Current` | ok | ok |
| `due` | ok: `PendingUntil` boundary | ok: pending before force | **C13** | **C5** |
| `job` | ok: `>=` on forceAfter, `<` on check interval | **C1** | **C5**, **C7** | **C11** |
| `handle` | ok | **C1**, **C7** | ok: stale request, missing entry, undecodable payload dropped | ok |
| `failed` | ok: notice at 3 or on hold | ok | – | – |
| `tell` | ok | ok: only repeated clears are suppressed | **C12** | ok: failed publish forgets `told` so it retries |
| `updateNow` | ok: 10 s | **C10** | **C13** | – |
| `status` | ok | ok: hash mismatch shows empty state | ok | – |

### Other changed functions
| Function | Verdict |
|---|---|
| `ddnsAPI.ServeHTTP` (`engine/ddns_api.go`) | paths, methods, ID pattern ok; **C10** |
| `newHandlerWithDeps`, `newConfigurationHandlerWithPKI`, `buildEngineRoutes`, `busGrants`, `serveEngine` (diff parts) | routing and wiring ok |
| `ddnsClient` (`outbound/ddns.go`) | ok: network override, local bind only with a family |
| `Service.handleDDNS` | ok: topic/entry/type checks, expiry before the slot wait (a job that expires while waiting runs with a dead context and publishes a failure the engine drops; harmless) |
| `Service.session` (diff part) | ack order ok through `order`; errors reuse `aliasFailed` |
| `host.ParseLinks` (diff part) | new fields copied; forever is 4294967295 so static addresses win in `own` |
| `validateDDNS` (`config/ddns.go`) | switch order ok; schema limits IPv4 to interface/check and IPv6 to interface/host; **C6** |
| `prepareDDNS`, `ddnsSecretFields`, `ddnsEntry.secrets` | ok: `{}` keeps, absent removes, nothing stored is an error |
| `ddnsInterfaceID`, `ddnsStatic64`, `ipv6Uplink`, `decodeSettings` | ok |
| `Store.DDNS` / `ddnsEntriesOf` | ok; hash covers name and `enabled`, so a rename or a disable/enable resets the state and republishes (Low, not listed) |
| `normalizeDeclaration`, `objects`, `prepareChangesWithCatalog`, `owner`, `rebaseValidation`, `realized`, `heldSecrets`, `secretKind`, `secretFields`, `changeTable`, `viewObject`, `publicSnapshot`, `safePointer`, `decodeDeclaration` (diff parts) | one more case each, following the neighbouring collection; ok |
| `ctlOperation`, `validChanged`, `validEnvelope` (`cmd/andaru/ctl.go`) | ok; `objectIDPattern` also gains `ovp` |
| Audit model and migration (`internal/audit`) | unexamined beyond the diff's added constant |

## 3. Outside my lens

- Two jobs of one entry can run at once in andaru-outbound (4 slots, no per-entry order) after a hash change or a timeout.
- `ddnsClient` builds a new `http.Transport` per call and never closes its idle connections.
- RFC 2136 ignores the public-only guard and the uplink binding (stated as intended in the code comment).
- IPv4 `own()` publishes a private or CGNAT address when the uplink has one (the PR says "first global address").
- Job payloads with credentials are stored durably in the bus log (`durable: true`), unlike ACME orders.
- `asked` is never pruned.

## 4. Not checked

- Nothing was executed; C2, C4 and C6 depend on `miekg/dns` v1.1.73 behaviour recalled from memory.
- Tests, `openapi.json`, man pages, `help.go`, `docs/dev/core-api.md`, the audit migration, the systemd unit and
  the tail of the schema diff (provider `settings`/`secrets` conditionals, `ddnsStored`/`ddnsView`) were not read
  in full.
- Whether the secrets map can hold a JSON `null` (which would make `ddnsEntriesOf` dereference a nil
  `*secretReference` at `config/ddns.go:320`) depends on that unread schema tail.
- Real provider API semantics (Cloudflare `name` filter, Hetzner `set_records` TTL, Porkbun error statuses).
