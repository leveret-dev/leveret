# andaru#286, lens `local-logic`: discovery report

Method: read the PR body, every changed Go file outside tests in full (`internal/ddns/*`, `internal/dnsapi`,
`internal/engine/ddns*.go`, `internal/config/ddns.go`, `internal/outbound/ddns.go`, the diffs of the rest), the
schema excerpts that bound the inputs, `fleet_local.go` and `render.KernelName` for the link mapping. Nothing was
run. The pre-walk subagent ran and its list was used as a cross-check; its one suspicion (`redact` with an empty
secret) does not hold, because `redact` skips values shorter than 3 bytes (`internal/ddns/ddns.go:265`).
Line numbers are from branch `pr`.

## 1. Candidates

| # | Reach | Confidence | Where | What is wrong | Scenario | Consequence | Reasoning / what would settle it |
|---|---|---|---|---|---|---|---|
| C1 | supported | sure (by reading, not run) | `internal/engine/ddns.go:419-420` with `:505-507`; `internal/ddns/api.go:75,133,170,226` | A `forceAfter` send that the provider answers "unchanged" never refreshes `PublishedAt`, so the family stays stale and is due again at once. | Cloudflare, Hetzner, DigitalOcean or Porkbun entry with `forceAfter` set; the address stays the same for `forceAfter` days. `job` marks the family `Due` (stale). The provider finds the record already holds the address and returns `OK, Unchanged`. `handle` updates `PublishedAt` only `if !Unchanged \|\| PublishedAt.IsZero()`, then calls `nudge`. `schedule` finds the family still stale and publishes a new job. | An endless loop of jobs, one per round trip, with no backoff: a zone lookup and a record GET against the provider each time, a state-file write and an Info log line each time, until the address changes. Provider rate limits or token blocks follow. | `stale` depends only on `PublishedAt`; nothing else stops it (`NextTry` is cleared on success). `TestDDNSForceAfter` does not answer with `Unchanged`. Settle: in that test, answer the forced job with `Outcome{OK:true, Unchanged:true}` and count the jobs. |
| C2 | supported | likely | `internal/ddns/custom.go:128-131,138-142` (`customSend` values and `expand`); `:44-58` (`CheckCustom`) | A template that names `{ipv4}` or `{ipv6}` is sent with an empty value when that published family has no address in the job. | Custom entry publishing both families, `combined` (or `perFamily` with the other family's placeholder). The IPv6 uplink has no address yet (`Waiting`), or the IPv4 check failed in `Run`, so `all` holds one family. `values["ipv6"]` is absent, `expand` writes `""`. | The request goes out as `...&myipv6=` (or JSON `"ipv6":""`). Depending on the provider it clears the record, auto-detects another address, or fails; the engine records success for the family that was present. A `success.contains` of `{ipv6}` expands to `""` and matches anything. | `CheckCustom` checks only that the family is published, not that it has an address at send time. `job` skips a waiting family (`ddns.go:416`) but still sends the other. |
| C3 | supported | likely | `internal/ddns/rfc2136.go:85-86` | A TSIG time error (`dns.ErrTime`) is a stop answer. | The box boots with a wrong clock (no RTC battery, NTP not yet synced) and the first RFC 2136 update runs. The server rejects with BADTIME, or the client's verification of the reply fails on time. | The entry is held until its configuration changes or an operator presses Update now, and the notification is raised, although a retry a minute later would succeed. | The comment at `:92-93` justifies stop answers as "no retry changes any of them"; a clock error is the one that a retry does change. NOTAUTH from the server for BADTIME is caught by the rcode branch too (`:94`). |
| C4 | supported | suspicion (rests on memory of miekg/dns and BIND) | `internal/config/ddns.go:237`; `internal/ddns/rfc2136.go:61,77,85` | `keyName` is validated after `ToLower` but used as written. miekg/dns looks the TSIG secret up by the exact owner name of the TSIG record. | `keyName` is `MyKey`. The request is signed under `MyKey.`. The server (BIND lower-cases key names) answers with `mykey.`. The client's map has only `MyKey.`, verification returns `ErrSecret`. | The update was applied, but the outcome is a stop failure: "the server's answer is not signed with the key". Entry held, notification raised, status shows failed. | Settle: run the in-process test server with a mixed-case key name and a lower-cased reply, or read `tsigSecretProvider` in miekg/dns v1.1.73. |
| C5 | supported | suspicion | `internal/engine/ddns.go:241-243` | The IPv6 pick is "longest valid lifetime" compared as remaining seconds, with no preference for the address already published. | An uplink with two global prefixes (two routers, or a renumbering overlap) whose RAs arrive at different times. Each RA makes its prefix's remaining lifetime the longest. | The published AAAA flips between the two addresses each time the other RA arrives: repeated provider updates and a record that never settles. | Remaining lifetimes from `ip -json addr` count down between RAs. Settle: fake links with two addresses whose lifetimes cross between two `schedule` calls. |
| C6 | supported | suspicion | `internal/host/links_linux.go:72-74,152-153`; `internal/engine/ddns.go:232-240` | Only `temporary` and `deprecated` are read. A `tentative` or `dadfailed` global address is eligible, for IPv6 and (first global) for IPv4 nothing else is filtered either. | The uplink's SLAAC address fails duplicate address detection, or is read while still tentative. | An address the box cannot use is published. | `ip -json addr` reports `tentative` and `dadfailed` as flags; the parser ignores them. |
| C7 | supported | likely | `internal/engine/ddns.go:266-267`; `internal/config/ddns.go:99-110,189` | The static /64 of a host source is "the first that is not `IsPrivate`". `IsPrivate` is false for link-local (`fe80::/64`) and other non-global prefixes; and a segment whose only static /64 is a ULA passes validation but never has a prefix. | (a) A LAN segment with static addresses `fe80::1/64` then `2001:db8:1::1/64`: the host address is built on `fe80::`. (b) A LAN segment with only `fd00:1::1/64`: validation accepts the entry (`len(ddnsStatic64(s)) > 0`), the engine says "the segment has no prefix yet" forever. | (a) A link-local AAAA is published. (b) The entry is accepted and never publishes, with a message that suggests waiting. | Whether segment validation allows a static `fe80::/64` address was not checked. |
| C8 | supported | suspicion | `internal/engine/ddns.go:188-190` | Delegated /64s are keyed by segment interface only; with several WANs delegating to the same segment the last one in `view.WANs` wins. | Two uplinks with prefix delegation, both assigning a /64 to the LAN segment. | The host source publishes the address from whichever WAN is last in the view, with no rule choosing it; if that WAN's prefix is withdrawn the entry changes address, and if the view order changes the record flips. | Depends on `generation.PrefixView` holding more than one WAN per segment; not traced. |
| C9 | default | likely | `internal/engine/ddns.go:448-450` against `:316-319` | `job` sets `st.LastCheck = now` before the job is published. A publish that fails leaves the check marked done. | IPv4 `check` source, periodic check due, `c.publish` returns an error (bus not ready at boot, bus refusing). | No check is made for 5 minutes although none ran. At boot this delays the first detection of the public address. | `schedule` does `continue` on the publish error without restoring `LastCheck`. A `Due` family is not affected, only the periodic check. |
| C10 | default | likely | `internal/engine/ddns.go:383-390,320,420` | A job that gets no answer is counted as a failure, but no family is marked `failed`, and `forced` was already deleted when the job was published. | The operator presses Update now (address unchanged) while andaru-outbound is down or restarting; the job expires. | The update the operator asked for is never sent; nothing is due afterwards. `Failures` stays at 1 with a `NextTry`, shown in the status, until some later job succeeds. The same holds for a `forceAfter`-independent periodic check job that is lost: `LastCheck` is spent (see C9). | After the timeout, `Due` is `force \|\| stale \|\| Failures>0 && Result=="failed"`; `force` is gone and `Result` is unchanged. |
| C11 | hostile / supported | likely | `internal/ddns/ddns.go:263-270` | `redact` replaces each secret independently, in map order, skips values shorter than 3 bytes, and matches only the literal value. | (a) Custom entry with secrets `user=abc` and `password=abcdef`: if `abc` is replaced first, the text becomes `[redacted]def`. (b) A 1 or 2 character secret. (c) An answer snippet (`custom.go` errors include up to 200 bytes of the body) that echoes the secret URL-escaped or base64 (basic auth). | Part or all of a secret reaches `ddns-result`, the state file, the status API and the notification. | (a) needs one secret to be a substring of another; sorting by length, longest first, removes it. |
| C12 | supported | suspicion | `internal/ddns/custom.go:154-163` | A body is escaped only when the Content-Type is JSON; any other body, `application/x-www-form-urlencoded` included, gets the values raw. | Custom POST with `Content-Type: application/x-www-form-urlencoded`, body `user=x&pass={secret.password}&ip={ip}`, and a password containing `&`, `+`, `%` or `=`. | The provider receives a different password or extra fields; the update fails with bad credentials, with nothing pointing at the cause. | The PR body lists the contexts as "query, raw, JSON", so raw may be intended; a form body is the common pfSense-style case. |
| C13 | supported | likely | `internal/engine/ddns.go:294-298`, `:541-565` | A changed entry starts with fresh state, but its raised notification is not cleared. | An entry is held by a stop answer (notification "not tried again until the entry changes"). The operator fixes the entry. The new state has `Held=false`; the notice stays until a job succeeds. If the fixed entry is waiting for an address, has an unresolved secret, or fails once or twice without a stop, the old text stays. | A notification that says the entry is held and names the old answer, while the entry is in fact being tried. | `tell(false)` runs only on success, on a disabled entry, or on deletion. |
| C14 | latent | sure | `internal/engine/ddns.go:487-522` | `handle` decides success by `failure == ""`. A result with no outcome, or a failed outcome with an empty `Error`, is a success. | No provider does this today (`failed` always carries text, every sent or checked family gets an outcome). A future provider returning `Outcome{}` for a family, or a result whose outcomes are both absent. | `Failures`, `NextTry` and `Held` are reset, "dynamic DNS updated" is logged and the notification cleared, while the family's `Result` is `failed`. A host or interface family then resends at once with no backoff (`Current != Published`). | Deciding on `!OK` instead of the error text would close it. |
| C15 | supported | suspicion | `internal/ddns/rfc2136.go:77-88` | A `tsigKey` that is not valid base64 fails inside miekg/dns before anything is sent and is treated as a retryable error. | The operator pastes the key with a typo or in hex. | The entry retries every 5 minutes forever with a low-level decoding error, where every other credential problem is a stop answer with a clear text. | The config layer does not validate the secret's form (it cannot see the value in `validateDDNS`). |
| C16 | supported | suspicion, outside lens | `internal/engine/ddns.go:335` | `schedule` rewrites `ddns-state.json` on every pass, changed or not. | Any box with one entry: a write and rename every 60 seconds, and one per result. | Constant small writes to the state partition of an appliance. | `save` is unconditional; `aliasFeeds`, the stated model, was not compared. |

## 2. Inventory and verdicts

Obligations: O1 boundaries, O2 decision points, O3 unpictured input, O4 work not lost within an operation,
O5 equivalence of rewritten code.

### `internal/engine/ddns.go`

| Function | Inputs and decision points | Verdict |
|---|---|---|
| `ddnsBackoff(n)` | `n` any int | O1 holds: `max(n-1,0)` covers `n<=0`, the shift is capped at 6 (320 s) and the result at 5 minutes; n=1 gives 5 s. |
| `family(name)` | `ipv4` or anything else | O2 holds: only the two constants reach it. |
| `load` / `save` | missing, unreadable, corrupt file; `entries: null` | O1-O3 hold: all fall back to an empty map. O4: see C16 (cost only). |
| `read` | prefix view with nil prefixes, non-/64, several WANs | C8. A non-/64 segment prefix is ignored, which leaves a host source waiting; consistent with the PR's "/64" wording. |
| `link` | Ethernet with and without MAC, virtual kinds, unknown name | O5 against `fleet_local.go:184-196`: same rules. Several kindless links with the same permanent MAC: last wins here, first-or-preferred there; not followed further. |
| `own` | links error, link missing, no address, IPv4 first global, IPv6 filters | C5, C6. IPv4 "first global" includes RFC 1918 and CGNAT addresses by design (the `check` source exists for that). Lifetime `0xFFFFFFFF` for static addresses compares correctly. |
| `host` | bad interface ID, delegated or static, no prefix | C7, C8. `copy(p[8:], h[8:])` equals the OR for a /64 because the prefix is masked (`ddnsStatic64`) or, for a delegated one, parsed with host bits that are then overwritten. The interface ID is validated to have zero upper bits and to be IPv6 (`config/ddns.go:113-120`). |
| `schedule` | entries error, new, changed, disabled, deleted entries, publish error | O2 holds for new/changed/deleted. C9 (publish error), C13 (changed entry), C16. Deleted entry: state goes only after the clear was published; a failed clear is retried next pass. |
| `observe` | unpublished family, three sources, waiting | O4 holds: an unpublished family is zeroed; a waiting check source keeps `Current` but `job` skips it. |
| `due` | unresolved, pending before and after expiry, forced, held, backoff | O1: `now == PendingUntil` counts as expired, `now == NextTry` as due; both consistent. C10 for what the expiry leaves behind. |
| `job` | force, stale, failed retry, check due or not, changed address | C1 (stale with `Unchanged`), C9. Boundary `now.Sub(PublishedAt) >= N days` and `now.Sub(LastCheck) < 5m` are consistent. A zero `LastCheck` gives a saturated duration, so the first check runs. |
| `handle` | gap, undecodable, stale request ID, entry gone, per-family outcomes | C1, C14. A result for a superseded job is dropped by the request ID. Partial failure keeps the good family's state and retries only the failed one. |
| `failed` / `tell` | failure count, stop, raise or clear, publish error | O1: raised from the 3rd failure or at once when held, as the PR states. Clears are deduplicated, raises are republished each failure (left to the notification layer). C13. |
| `updateNow` | unknown or disabled ID, within 10 s, held entry | O2 holds; inside the 10 s window it answers accepted without asking, which `openapi.json` documents. `asked` is never pruned (one entry per ID ever asked; small). |
| `status` | changed hash, unpublished family, unresolved | O2 holds. |

### `internal/ddns`

| Function | Verdict |
|---|---|
| `Run` | O2 holds for unknown provider, check failure, wrong-family address, due and not-due families. A not-due, not-checked family produces no outcome, which `handle` treats as "no news". C14 is the engine side. |
| `familyOf`, `check`, `checkOne` | O1-O3 hold: status other than 200, JSON or plain answer, non-address, wrong family, IPv4-mapped, non-public are all refused. The built-in services are IPv4 only, and the schema allows `check` for IPv4 only. |
| `unwrapURL`, `snippet` | Hold. `snippet` cuts at 200 bytes and repairs a split rune. |
| `redact` | C11. |
| `names`, `recordType`, `each`, `failed` | Hold. A two-label host gives one candidate zone, itself. |
| `cloudflare.Update` | C1. Otherwise O2 holds: zone error, no zone, find, match, patch, create. With several records and none matching, only the first is patched (the others stay). |
| `hetzner.Update` | C1. 404 on the RRset creates it; any other set is replaced by one record. |
| `digitalocean.Update` | C1. Whether the record list filter takes the FQDN for an apex name was not checked against the API. |
| `porkbun.Update` | C1. An HTTP 200 with a status other than `SUCCESS` is a retryable "refused". |
| `zoneErr`, `refused`, `apiFailed`, `noZone`, `same`, `relativeOr` | Hold. `zoneErr` matches the text `status 401`/`status 403` that `dnsapi.Call` produces; no response body is in that text. |
| `duckdns.Update`, `duckdnsSend` | O2 holds: sends every family in `all`, IPv6 alone when only IPv6 is present, reports the one answer for each family sent. `KO` is always a stop. |
| `rfc2136.Update`, `rfc2136Send` | C3, C4, C15. Defaults for port, TTL and algorithm are right; unknown algorithm is a stop; the schema bounds TTL and the algorithm enum. |
| `CheckCustom`, `pfsense` | C2. Otherwise holds: URL form, http needs the flag, `{ip}` refused in combined mode, unknown secrets refused, the regex is compiled with placeholders replaced. Secret names are alphanumeric by schema, so every `{secret.name}` matches the placeholder pattern. |
| `custom.Update`, `customSend` | C2, C12. Values are substituted once (a secret holding `{ip}` is not expanded again); header values with line breaks are refused; the scheme is checked again after expansion. |

### `internal/dnsapi` and `internal/acme/dns.go` (O5)

`Client`, `PublicOnly`, `Public`, `Call`, `Zones`, `Relative`, the prefix table and the four zone lookups are
the base code moved without change in behaviour: same loops, same continue and break conditions, same error
texts, same request order. ACME passes `zones(fqdn)` as before, and `providerClient` builds the same client for
the same condition. Porkbun's lookup no longer decodes `id`, which the old lookup did not use. O5 holds.

### `internal/config/ddns.go`

| Function | Verdict |
|---|---|
| `prepareDDNS` | Holds: `{}` keeps the stored reference, fails with a path when there is none; non-empty objects pass through. |
| `ddnsStatic64`, `ipv6Uplink`, `ddnsInterfaceID` | C7 for which /64s qualify. The interface ID check is right at its boundaries (`::` refused, upper 64 bits must be zero, IPv4 and zoned forms refused). |
| `validateDDNS` | Each family reports its first problem only (one `switch`); a second problem appears after the first is fixed. Host-name, DuckDNS, family support, secret sets, Custom and RFC 2136 rules match the PR text. C4 (key name case), C7(b). |
| `decodeSettings`, `ddnsEntriesOf`, `Store.DDNS` | Hold. The hash covers the marshalled entry and each resolved secret's ID and version; unresolved secrets are listed and left out. |

### `internal/outbound`, API, CLI, audit, plumbing

| Function | Verdict |
|---|---|
| `ddnsClient` | Holds: family forces `tcp4`/`tcp6`, the local address is bound only with a family, the public-only control is skipped only when private is allowed. |
| `handleDDNS` | Holds: malformed, mismatched and expired jobs are acked and skipped; a job that waited past its expiry for a slot runs with an expired context and answers a failure the engine has already counted. |
| `session` changes | Same pattern as the alias consumer; not compared line by line with the bus's ack rules. |
| `ddnsAPI.ServeHTTP` | Holds: status is GET/HEAD; update needs POST, no body, an actor and a well-formed ID before the audit starts. |
| `ctlOperation`, `validEnvelope`, `validChanged` | Hold. |
| audit v5, `changes.go`, `secrets.go`, `views.go`, `sqlite.go`, `canonical.go`, `history.go`, `schema.go` | Additions that follow the neighbouring collections; read, not traced. |

## 3. Outside my lens, and not checked

Outside my lens:
- The Custom provider has no stop answer: a 401 is retried every 5 minutes forever, and without `success` a 200 "badauth" body counts as published.
- Binding the uplink's address does not pick the uplink without source routing (the code's own `shortcut:` comment).
- A stop answer on one family holds the other family too.

Not checked:
- Nothing was run; C1 in particular is traced by reading only.
- miekg/dns v1.1.73 source and BIND's key-name handling (C3, C4, C15 rest on memory).
- DigitalOcean's record filter for an apex name, Hetzner's `add_records` on a missing RRset, Cloudflare's status code for a malformed token.
- `generation.PrefixView` (C8), segment validation of static link-local addresses (C7), the notification layer's handling of repeated raises.
- "A secret left out of a replace is removed": the generic secret pruning in `changes.go` was not traced for `ddns`.
- `safePointer` and whether Custom header names or secret names are masked in error paths.
- Test files, `schema.json` beyond the excerpts that bound inputs, `openapi.json`, man pages and docs.
