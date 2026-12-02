# andaru#286, lens: external-contracts (discovery)

Nothing was run. `miekg/dns` v1.1.73 is not in the local module cache and the network is off, so every claim about
miekg internals and about the providers' HTTP APIs is from memory of their source and documentation. Those rows are
marked "likely" or "suspicion", never "sure".

## 1. Candidates

| # | Impact | Reach | Sure | Where | What is wrong |
|---|--------|-------|------|-------|---------------|
| C1 | Medium | latent | likely | `internal/ddns/rfc2136.go:71-83` | The TCP fallback resends the same `*dns.Msg`, which no longer carries its TSIG record. |
| C2 | Medium | supported | likely | `internal/ddns/rfc2136.go:61,77,85`; `internal/config/ddns.go:237` | A TSIG key name with an upper-case letter is accepted, then the signed reply fails verification and the entry is held. |
| C3 | Medium | supported | likely | `internal/ddns/rfc2136.go:85,94` | A clock-skew TSIG failure (BADTIME, `dns.ErrTime`) is a stop answer, so a transient condition holds the entry. |
| C4 | Medium | supported | likely | `internal/engine/ddns.go:287,384,398,426,419` | All scheduling state is wall-clock time saved to disk; a backward clock step freezes an entry, and Update now cannot free it. |
| C5 | Medium | supported | likely | `internal/config/schema.json` (`ddnsAPISettings`, `ddnsCloudflareSettings`, ttl 1..86400); `internal/ddns/api.go:86,123,182,243` | The schema accepts TTLs each provider refuses, so the create fails on every retry, never as a stop answer. |
| C6 | Low | supported | likely | `internal/ddns/rfc2136.go:77-88`; `internal/config/ddns.go:222-241` | A `tsigKey` that is not base64 is never validated; miekg's decode error is treated as transient and retried forever. |
| C7 | Medium | supported | suspicion | `internal/host/links_linux.go:74-76`; `internal/engine/ddns.go:238` | The IPv6 pick skips `temporary` and `deprecated` but not `tentative` or `dadfailed` addresses. |
| C8 | Low | supported | likely | `internal/ddns/api.go:135-136` | Hetzner `set_records` with `[{value}]` drops each record's `comment` and any other record in the RRset; the PR says other fields are kept. |
| C9 | Low | supported | suspicion | `internal/ddns/api.go:79-80` | Cloudflare PATCH is sent with `content` alone; the published schema lists `name`, `type` and `ttl` as required. |
| C10 | Low | supported | suspicion | `internal/ddns/api.go:233-237` | Porkbun `editByNameType` is sent without `notes`/`prio`; whether omitted fields are kept is not established. |
| C11 | Low | supported | suspicion | `internal/ddns/api.go:164` | DigitalOcean's `name` filter is given the FQDN; for the zone apex the documented form is not confirmed. |
| C12 | Low | supported | sure | `internal/ddns/custom.go:173-179` | Go ignores a `Host` (and `Content-Length`) entry in `req.Header`; a Custom header of that name is silently not sent. |
| C13 | Low | default | sure | `internal/outbound/ddns.go:38-46` | Every `n.HTTP` call clones a new `http.Transport` that is never closed; each keeps its idle connection and goroutines for 90 s. |
| C14 | Low | supported | suspicion | `internal/ddns/api.go:31-33,45` | 403 is always a stop answer; providers also answer 403 for conditions that pass (Cloudflare edge blocks, Hetzner limits). |
| C15 | Low | supported | suspicion | `internal/ddns/duckdns.go:60-62` | DuckDNS `KO` is always a stop answer; `KO` is the service's only failure body. |
| C16 | Low | supported | suspicion | `internal/dnsapi/dnsapi.go:57-73`; `internal/ddns/ddns.go:248` | `Public` now also judges check answers; it rejects 6to4 and Teredo and accepts some reserved IPv6 ranges. |
| C17 | Low | default | sure | `internal/engine/ddns.go:312-314` | Jobs carry credentials and are published durable, so they are written to the bus's SQLite log. |

### Scenarios and reasoning

**C1. TCP fallback sends an unsigned UPDATE.**
- Scenario: the server answers the UDP UPDATE with TC set. The code builds a TCP client and calls
  `ExchangeContext(ctx, m, server)` with the same `m`.
- Reasoning: miekg's `TsigGenerateWithProvider` removes the TSIG record from the message it signs
  (`m.Extra = m.Extra[0 : len(m.Extra)-1]`, commented "kill the TSIG from the msg"). `Conn.WriteMsg` signs only when
  `m.IsTsig() != nil`. So the second exchange packs `m` without TSIG.
- Outcome: the server refuses the unsigned update (REFUSED or NOTAUTH), which line 94 turns into a stop answer. The
  entry is held and the notice is raised, for an update the UDP exchange may already have applied.
- The test server listens on UDP only (`rfc2136_test.go:17`), so the fallback the PR body names is untested.
- Settle: read `tsig.go` in v1.1.73, or answer a test UPDATE with `Truncated` and inspect the TCP request.

**C2. Mixed-case TSIG key name.**
- Scenario: `keyName` is `DDNS-Key`. `validateDDNS` lower-cases it only for the pattern check; the stored value keeps
  its case. `rfc2136Send` uses `dns.Fqdn(s.KeyName)` as the `TsigSecret` map key.
- Reasoning: miekg looks the secret up with the key name read from the reply (`TsigSecret[t.Hdr.Name]`), an exact
  string match. BIND down-cases a key's name when it creates the key, and signs replies under that name.
- Outcome: the lookup misses, miekg returns `ErrSecret`, and line 85 reports "the server's answer is not signed with
  the key" as a stop answer. The server has already applied the update; the engine records a failure and holds the
  entry.
- Settle: a test server that answers under the lower-cased key name.

**C3. Clock skew is a stop answer.**
- Scenario: the box boots without a correct clock (no RTC battery, NTP not yet synchronised) and an address is due.
  The server rejects the request with TSIG error BADTIME, which RFC 8945 carries in a NOTAUTH response. Or the reply's
  time is outside the fudge and miekg returns `ErrTime`.
- Outcome: both paths set `Stop`. The entry is held "until its hash changes" and the notice says the provider refused
  the update. The clock is right a minute later, yet nothing retries until an operator acts.
- NOTAUTH also means "not authoritative for the zone" (RFC 2136), where stopping is right; the code cannot tell the two
  apart without reading the reply's TSIG error field.

**C4. Wall-clock state survives a clock step.**
- `now := c.now().UTC()` strips the monotonic reading; `PendingUntil`, `NextTry`, `LastCheck` and `PublishedAt` are
  wall-clock values written to `ddns-state.json`. Outbound compares `job.Expires` to its own wall clock.
- Scenario: a job is published while the clock is ahead (bad RTC value, manual set). The clock is then stepped back.
- Outcome: `due` returns `PendingUntil.Sub(now)` for as long as the difference lasts. `updateNow` clears `Held` and
  `NextTry` but not `Pending`, and `due` tests `Pending` first, so Update now does nothing. `LastCheck` in the future
  stops checks; `PublishedAt` in the future defeats `forceAfter`. Only a changed entry (new hash) resets the state.
- A forward step is harmless: jobs expire, one failure is counted and the next try follows.

**C5. TTLs the providers refuse.**
- Cloudflare accepts 1 (automatic) or 60 to 86400 (30 on Enterprise). DigitalOcean's minimum is 30. Hetzner's is 60.
  Porkbun's is 600. The schema accepts 1 to 86400 for all four.
- Outcome: the create call answers 400 or 422, `apiFailed` marks it not a stop, and the engine retries every 5 minutes
  for good. The save succeeded, so the operator learns of it only from the notice.
- Settle: each provider's documented minimum; whether Porkbun rejects or raises a low TTL.

**C6. Unvalidated TSIG secret.**
- miekg base64-decodes the secret when it signs. A hex key, or one pasted with its `key "…" { … }` wrapper, gives a
  base64 `CorruptInputError`, which matches none of the four errors at line 85.
- Outcome: retried forever with "illegal base64 data at input byte N". Nothing at save time rejects it.

**C7. Tentative and failed-DAD addresses.**
- iproute2 prints each address flag as its own boolean: `temporary`, `deprecated`, `tentative`, `dadfailed`,
  `optimistic`. The change reads the first two only.
- Scenario: the uplink gains a SLAAC address whose duplicate address detection fails. It stays on the link, flagged
  `dadfailed`, with a full valid lifetime.
- Outcome: `own` can pick it as the address with the longest lifetime and publish an address the box does not answer
  on. It is also used as `Local`, so the per-family bind fails with `EADDRNOTAVAIL`.
- Settle: the `ip -json addr` output for such an address on the image's iproute2.

**C8 to C11. Provider request shapes.**
- C8: Hetzner's records are `{value, comment}`. `set_records` replaces the RRset's records, so a comment and any
  second record are lost. The PR body promises "keeping its TTL, proxied flag and other fields".
- C9: partial PATCH bodies have long worked at Cloudflare, but the current schema marks more fields required. Settle
  with one live call.
- C10: settle from Porkbun's edit documentation for omitted `notes` and `prio`.
- C11: settle with one live call for an apex name.

**C12. Reserved headers.** `net/http` takes the Host from `req.Host` and the length from `req.ContentLength`. The schema
allows a header named `Host`. Services that route on a custom Host get the URL's host with no error shown.

**C13. Transport per call.** `ddnsClient` runs once per job and once per due family for Custom. No keep-alive is ever
reused, and each transport holds a connection until `IdleConnTimeout`. Bounded, so only cost.

**C14, C15. Stop answers on ambiguous replies.** A stop answer needs an operator. Any provider reply that also covers a
passing condition turns an outage on their side into a held entry.

**C16. `Public` on check answers.** Missing from the non-public list: `fec0::/10`, `3fff::/20`, `5f00::/16`,
`2001:2::/48`, `192.88.99.0/24`. Rejected though routable in principle: `2002::/16`. The schema allows the check source
for IPv4 only, so today only the IPv4 rows matter.

**C17. Credentials in the bus log.** `internal/outbound/outbound.go` says of ACME: "an order carries credentials, so it
is never in the bus's log". DDNS jobs carry `Secrets` and use a durable consumer. Delivery jobs do the same, so there is
precedent both ways. Mostly outside this lens.

## 2. Inventory

Supported platform: Linux only (the Andaru image; CI runs `fedora:44` for the root suites; `links_linux.go` names
Debian's iproute2). Go 1.27.4 (`go.mod`). `miekg/dns` v1.1.73, promoted to a direct dependency.

| Row | Obligations checked | Verdict |
|-----|---------------------|---------|
| `miekg/dns` client, TSIG, UPDATE (`rfc2136.go`) | 1, 2, 3 | **C1, C2, C3, C6.** Message shape is right: `SetUpdate`, `RemoveRRset` (class ANY, TTL 0), `Insert`, TSIG last. The five algorithm constants exist. `reply` is read only when `err == nil` or the rcode branch, where it is non-nil. |
| `net/http` client and transport (`outbound/ddns.go`, `dnsapi.Client`) | 1, 2 | Holds: forcing `tcp4`/`tcp6` in `DialContext` also limits resolution to that family; `Control` sees the resolved address, so `PublicOnly` cannot be bypassed by DNS; `Proxy = nil`; redirects refused. **C13.** |
| `net.Dialer.LocalAddr` | 1, 4 | Holds on Linux: bind to the address with port 0. The code's own `shortcut:` comment states the routing limit. A lost address gives a transient error. |
| `net/http` request building (`custom.go`, `dnsapi.Call`) | 1, 2, 3 | **C12.** Otherwise holds: `strings.Reader` and `bytes.Reader` bodies set the length; header line breaks refused; invalid header names fail in the transport with no value in the error. |
| `net/url` escaping (`custom.go`) | 1, 3 | Holds for query values. `QueryEscape` is also applied to placeholders in the path; addresses and host names contain nothing it changes harmfully. |
| `encoding/json` string escaping for JSON bodies | 1, 3 | Holds: `Marshal` of a string minus its quotes is a valid JSON string body. |
| `mime.ParseMediaType` | 1 | Holds: an error gives an empty type, so the body is sent raw. |
| `regexp` (RE2) for `success.regex` and config patterns | 1, 2 | Holds: validated at save with placeholders replaced, compiled again at send with `QuoteMeta`. |
| JSON Schema 2020-12 via `santhosh-tekuri/jsonschema` v6 | 1 | Holds: new patterns use no construct outside RE2. **C5** for the TTL bounds. |
| `net/netip` (`Public`, `familyOf`, `same`, interface ID) | 1, 2 | Holds. `same` compares parsed addresses, so a provider's own formatting does not matter. **C16.** |
| Go `time`, `omitzero`, timers (`engine/ddns.go`) | 1, 5 | `omitzero` and `Reset` without a drain are fine at Go 1.27. **C4.** |
| iproute2 `ip -json` address fields (`links_linux.go`) | 1, 2, 4, 5 | `temporary`, `deprecated`, `valid_life_time` match iproute2's JSON keys; forever is 4294967295, which fits `uint32`. **C7.** Not checked: the exact arguments `ReadLinks` passes. |
| Cloudflare API v4 | 1, 3 | Zone and record lookups, create with `ttl: 1` for automatic: hold. **C5, C9, C14.** |
| Hetzner Cloud DNS API (`api.hetzner.cloud/v1`) | 1, 3 | RRset paths and `add_records`/`set_records` match my memory of the API. **C5, C8, C14.** Suspicion only: the API is recent. |
| DigitalOcean API v2 | 1, 3 | PATCH carries `type`, which the API requires. **C5, C11.** |
| Porkbun API v3 (`api.porkbun.com`) | 1, 3 | Host is the current one; TTL sent as a string as the API returns it. **C5, C10.** |
| DuckDNS update URL | 1, 3 | Holds: `ipv6` set turns off source detection, as the PR claims; `OK`/`KO` bodies. **C15.** |
| Check services (`api.ipify.org`, `ipv4.icanhazip.com`) | 1, 2 | Holds: plain-text address, trimmed; both are IPv4-only and the schema allows the check source for IPv4 only. |
| RFC 2136 / RFC 8945 semantics | 3 | **C3.** REFUSED and NOTZONE as stop answers are right. |
| SQLite (`ddns_changes`, audit layout v5) | 1, 6 | Holds by pattern: `CREATE TABLE IF NOT EXISTS` in `additiveDDL`; audit rebuild reuses the existing migration. Not traced further. |
| systemd unit `andaru-outbound.service` | 4, 6 | Holds: only the description changed. `RestrictAddressFamilies` allows INET and INET6; UDP and TCP to a LAN server need no capability. |
| Event bus consumer (`ddns-update/#`, declared at engine start) | 6 | Declared before outbound attaches, as the alias consumer is. **C17.** |
| Upgrade and first run | 6 | State file absent is handled; unreadable state starts empty with a warning. An old outbound with a new engine cannot occur on an image-based system (one binary). |
| Tests: `httptest`, in-process `miekg/dns` server | 1, 4 | Loopback only, port 0. No TCP listener, so C1's path is untested. |

## 3. Outside my lens

- `ddns.Job` credentials in the durable bus log (C17) belongs to a security lens.
- IPv4 "first global address" can be an RFC 1918 or CGNAT address on the uplink and is published as it is.
- `redact` misses a secret that appears encoded (URL-escaped, base64 of basic auth) in an error.
- Combined and DuckDNS updates resend families that are not due; harmless, but it resets `PublishedAt` logic paths.
- `handle` returns an error when `entries` fails, and holds `c.mu` across a 10 s store read.

## Not checked

- miekg/dns v1.1.73 source (not cached, no network): C1, C2, C3, C6 rest on memory.
- Every provider API against its live documentation.
- `internal/acme/dns.go` after the move, `openapi.json`, the CLI, man pages, `changes.go`, `views.go`, `canonical.go`.
- The arguments `ReadLinks` passes to `ip`, and `generation.ReadPrefixView`.
- Nothing was executed.
