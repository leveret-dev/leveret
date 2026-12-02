# andaru#286, lens: security (discovery stage)

Read: PR body, all production Go in the diff (`internal/ddns`, `internal/dnsapi`, `internal/outbound/ddns.go`,
`outbound.go`, `internal/engine/ddns.go`, `ddns_api.go`, `events.go`, `security.go`, `socket_linux.go`,
`internal/config/ddns.go` and the other config diffs, `schema.json` ddns parts, `links_linux.go`, `ctl.go`), plus the
other side outside the diff: `internal/bus` (log, grants, add-on rules), `internal/addon/manifest.go`,
`internal/acme/acme.go`, `internal/notify` cleaners, `config/views.go`, the event stream. Nothing was run.

## 1. Candidates

| # | Impact | Reach | Sure? | Where | What |
|---|--------|-------|-------|-------|------|
| 1 | High | hostile | sure (gap) / likely (exploit) | `internal/bus/addons.go:29-37`, `internal/addon/manifest.go:1136-1145` (both untouched), `internal/engine/events.go:67`, `internal/engine/ddns.go:407-408` | Add-ons may subscribe and publish on `ddns-update/#` and `ddns-result/#` |
| 2 | High | hostile | sure (stop on bad signature) / suspicion (unsigned reply accepted) | `internal/ddns/rfc2136.go:79-95` | A forged DNS reply holds an entry for good, or fakes a success |
| 3 | Medium | supported | likely | `internal/ddns/ddns.go:263-270`, `272-277`; `custom.go:165,197,201` | Redaction misses encoded, truncated, nested and short secrets |
| 4 | Medium | hostile / supported | likely | `internal/outbound/ddns.go:20,74-79`; `internal/engine/ddns.go:383-390` | 4 update slots are shared by all entries; stalled endpoints fail the others |
| 5 | Low | default | sure | `internal/engine/ddns.go:312-314`, `internal/ddns/ddns.go:44-52` | Jobs with credentials are written to `bus.db` (durable) |
| 6 | Low | latent / hostile | likely | `internal/engine/ddns.go:466-514` | Engine stores a result's `address` and `error` unchecked and unbounded |
| 7 | Low | hostile | suspicion | `internal/engine/ddns.go:238-243` | IPv6 pick by longest valid lifetime lets a rogue RA choose the published AAAA |
| 8 | Low | default | suspicion | `internal/engine/security.go:122`, `internal/engine/ddns.go:547,654` | Provider answer text needs `configuration.read` in the notice but only `status.read` in the status |
| 9 | Low | default | likely | `internal/outbound/ddns.go:38-48` | A new `http.Transport` per client call, never closed |
| 10 | Nit | supported | sure | `internal/engine/ddns.go:580-584`, `ddns_api.go:65` | Update-now limit answers 202 and audits success when it did nothing; `asked` never pruned |

### 1. Add-on bus rules do not cover the new topics

- **Party:** an add-on (its author, or whoever compromises it). It controls its manifest's `bus.subscribe` / `bus.publish`.
- **Fact:** the PR adds `ddns-update/#` (carries `Job.Secrets`: API tokens, TSIG keys, Custom passwords) and
  `ddns-result/+`. The two deny lists that keep add-ons off internal topics, `forbiddenBusSubscribe`/`forbiddenBusPublish`
  in `internal/addon/manifest.go` and their mirror in `internal/bus/addons.go`, still list only
  `notification, delivery, alias-fetch, alias-result, config, apply, notifications, certificate, acme-order, acme-result`.
  `git diff base pr --stat -- internal/bus internal/addon` is empty. The ACME change added its topics to both lists (its
  spec line 143, 347).
- **Scenario A (read):** manifest subscribes `ddns-update/#`. Every job, with every entry's resolved credentials, is
  delivered to the add-on. Gain: DNS provider API tokens (Cloudflare tokens can edit whole zones).
- **Scenario B (drive outbound):** manifest publishes `ddns-update/x`. The add-on sends a job of its own:
  `provider:"custom"`, `allowPrivateAddress:true`, `allowInsecureHttp:true`, any method, headers, body, URL.
  `handleDDNS` only checks `job.Entry == topic entry`, the type and a non-empty ID. andaru-outbound sends the request
  from the host's network position. With `success.contains` set to miss, the first 200 bytes of the answer come back in
  the error on `ddns-result/x`, which the add-on may also subscribe to. `rfc2136` gives arbitrary signed or unsigned DNS
  UPDATEs to any server. Gain: request forgery to LAN and loopback services, with a read channel.
- **Scenario C (forge results):** manifest publishes `ddns-result/<id>`; the request ID comes from scenario A. A forged
  `{ok:true}` makes the engine record an address as published without sending it. A forged `{stop:true,error:"…"}`
  holds the entry and raises a warning notification whose detail is the add-on's text, sent on to the notification
  channels.
- **Reasoning / unsure:** I did not confirm that a token-listener client may publish durably or attach a durable
  consumer; a live subscribe is enough for A and C. Settle: an add-on manifest test with `ddns-update/#` in
  `bus.subscribe`, and `bus.SetClient` with the same grant.

### 2. RFC 2136: reply is trusted more than it is authenticated

- **Party:** anyone who can put a UDP packet in front of the server's answer: on-path on the LAN or WAN, or off-path
  with a spoofed source (16-bit ID plus source port to guess; the first attempt is UDP, `rfc2136.go:78`).
- **Stop on a bad signature (sure):** `errors.Is(err, dns.ErrSig | ErrSecret | ErrKeyAlg | ErrTime)` returns
  `failed(…, true)`. One forged reply with a wrong MAC makes the entry `Held` "until the entry changes"
  (`engine/ddns.go:395`, `533`). The entry then never updates again without an operator. A failed check of the
  *answer's* signature says nothing about our credentials, yet it is treated as "no retry changes this".
- **Stop rcodes without proof (suspicion):** `NOTAUTH/REFUSED/NOTZONE` also stop. As I recall `miekg/dns`'s client only
  verifies TSIG when the reply carries a TSIG RR (`if t := m.IsTsig(); t != nil { TsigVerify… }`); the code here never
  checks `reply.IsTsig() != nil`. Then an unsigned forged `REFUSED` stops the entry, and an unsigned forged `NOERROR`
  is recorded as published (`Outcome{OK:true}`), so the name keeps the old address, which the ISP may hand to another
  customer. Settle: read `client.go` of miekg/dns v1.1.73 (module cache was off-limits), or answer the in-process test
  server without TSIG and see `OK`.
- Also: the server is dialed with no public-only guard and no source binding (intended, "usually on the LAN"); recorded
  in the inventory, not a candidate.

### 3. Redaction is exact-match on raw values only

`redact` (`ddns.go:263`) replaces each secret's literal value, if `len >= 3`, in `Outcome.Error`. The error then goes to
both services' journals, `ddns-state.json`, `GET /status/ddns` (`status.read`), the `ddns/<id>` notification detail and
from there to the notification channels (mail, webhook, …).

- **Party:** the remote endpoint (or anything in front of it that echoes requests: error pages, proxies, WAFs). It
  controls the answer body, of which `snippet` keeps 200 bytes (`custom.go:197,201`; `duckdns.go` unexpected answer).
- Misses:
  - **Encoded forms.** Custom puts secrets in the URL through `url.QueryEscape`, in a JSON body through JSON escaping,
    and in `Authorization: Basic base64(user:password)`. An echo of the request line, body or header holds the
    encoded form, which differs from the raw value for any secret with a character outside `[A-Za-z0-9_.~-]` (and
    always for basic auth). Not redacted.
  - **Truncation before redaction.** `snippet` cuts at 200 bytes, then `redact` runs. A secret that straddles byte 200
    leaves its prefix in the clear.
  - **One secret inside another.** Map order is random; if `password` is a substring of `token` and is replaced first,
    the rest of `token` stays.
  - **Short secrets** (1-2 bytes) are never redacted; nothing sets a minimum length.
  - Secrets typed straight into Custom `headers`/`url`/`body` (pfSense-style URLs) are not secrets to `redact` at all.
- Outcome: a credential readable by an account with `status.read` only, and sent to external notification channels.

### 4. One shared limit for all entries

`maxUpdates = 4` slots for every entry. A job holds its slot until its provider calls end; each HTTP call may take 30 s
and a job up to its 3-minute deadline (zone lookups loop over every parent name of the host name, check services add
two more calls).

- **Party:** the operator of one Custom endpoint or check service, or a network party that blackholes it. Reach also
  "supported" with no attacker: four entries on a dead provider.
- **Scenario:** four entries point at an endpoint that accepts the connection and never answers. Their jobs fill the
  slots again as soon as each retry is published. A fifth, healthy entry's job waits in `handleDDNS` for a slot,
  passes `Expires`, and is then skipped as expired or cut by `jobCtx`. The engine books "andaru-outbound did not
  answer", backs off, and after 3 rounds raises a notification for the healthy entry. Its address change is not
  published while the stall lasts.
- No per-entry or per-host share; the limit is global (obligation 5).

### 5. Credentials in the durable bus log

The job is published with `durable=true`, so its payload, secrets in clear, is a row in `<stateDir>/bus.db` until every
consumer's cursor has passed it and the hourly prune runs; with andaru-outbound down, up to the 7-day retention. Each
retry and each 5-minute check writes another copy. The design says this is intended ("as notification deliveries do"),
while ACME states the opposite rule for the same kind of credential (`acme.go:27-28`: "Orders carry credentials, so
both are published non-durable and never reach the bus's log"). Not checked: `bus.db` mode, and whether backups or the
`.unreadable-<time>` copies made by `openBus` keep these rows forever.

### 6. Engine trusts the result's fields

`handle` copies `Outcome.Address` into `Current`/`Published` without parsing it, and `Outcome.Error` at any length (bus
payload limit 512 KiB) into the state file, the log line, the status answer and the notification (the detail is cut by
`notify.Detail`; the others are not). andaru-outbound is the unprivileged, network-facing side; a compromised one, or
an add-on through candidate 1, decides what the privileged engine persists and shows. A non-address in `Published`
then never equals `Current`, so the entry is sent every minute. Bound: the request ID must match `Pending`.

### 7. IPv6 address choice follows the longest lifetime

`own` picks, among global, non-temporary, non-deprecated, non-ULA addresses, the one with the largest
`ValidLifetime`. A party on the uplink's segment can send a Router Advertisement for a prefix of its choice with a
long lifetime; the box autoconfigures an address in it, and that address wins and is published. The party can hold
the same address elsewhere and receive the name's traffic after it leaves the link. What would settle it: whether
uplinks accept RAs from any on-link sender, and whether other code already ranks by prefix origin.

### 8. Same text, two capabilities

The notification is restricted with `Requires: configuration.read` because its detail is the provider's answer. The
same answer (`fs.Error`), with host names and providers, is in `GET /api/v1/status/ddns` for `status.read`. Either the
restriction on the notice is pointless or the status leaks what the notice protects. Settle: the project's rule for
what `status.read` may see.

### 9. Transport per call

`ddnsClient` clones `http.DefaultTransport` on each `n.HTTP(...)` call and never calls `CloseIdleConnections`. Idle
connections and their goroutines live for the 90 s idle timeout after every job. Bounded, but grows with entries ×
retry rate; a remote that keeps connections open adds to it.

### 10. Update now

Within the 10 s window `updateNow` returns `true` without doing anything; the API answers 202 and writes a
`ddns.update` success audit row each time, so the audit log grows at request rate and says an update was asked when
none was. `asked` keeps an entry per ID for the engine's lifetime.

## 2. Inventory

Obligations: O1 data stays data; O2 authorised where executed; O3 nothing private leaves; O4 not trusted for being
there; O5 cost bounded per party; O6 parsers withstand bad input; O7 failure denies.

### Entry points

| Entry | Verdicts |
|-------|----------|
| Config write `/api/v1/config/ddns` (operator with `configuration.write`): hostname, settings, secrets, service URL | O1 holds: hostname regex (lowercase LDH), header names `^[A-Za-z0-9-]{1,64}$`, method enum, secret names `^[A-Za-z][A-Za-z0-9]{0,31}$`, settings decoded with `DisallowUnknownFields`, sizes bounded by schema (256 entries, 16 headers, 8 secrets). O2 holds: routes in `security.go` (read/write split). O3 holds: views go through `acmeView`, which replaces each secret reference; hash uses secret versions, not values. O6 holds: regex is RE2, compiled at validation. Residual: secrets typed into `headers`/`url` are plain config (in candidate 3). |
| `POST /api/v1/ddns/{id}/update` | O2 holds: `configuration.write` route, verified actor required, ID regex before audit. O5: per-entry 10 s limit, in memory (candidate 10). O7 holds: audit unavailable gives 503 before acting. |
| `GET /api/v1/status/ddns` | O2: `status.read`. O3: candidate 8, candidate 3. |
| Bus `ddns-update/<id>` into andaru-outbound | O2/O4: **fails**, candidate 1 (add-ons may publish and subscribe). Checks present: topic/entry match, type, ID, expiry. O3: payload never logged (holds); durable log, candidate 5. O5: candidate 4. O7 holds: unreadable job is acked and skipped, logged without payload. |
| Bus `ddns-result/<id>` into the engine | O2/O4: outbound's grant is `ddns-result/+`; add-ons not excluded, candidate 1. O6: candidate 6. Pending-ID match holds for stale results. |
| Provider HTTP answers (Cloudflare, Hetzner, DigitalOcean, Porkbun, DuckDNS, Custom) | O1 holds: IDs from answers go through `url.PathEscape`/`FormatInt`; bodies capped (1 MiB, 64 KiB, 1 KiB); TLS verified; no redirects; `snippet` strips control characters. O3: candidate 3. O5: candidate 4. O7 holds: non-2xx and unreadable JSON fail; Porkbun needs `SUCCESS`. |
| Check service answer | O1 holds: must parse as an address of the family and be public; 1 KiB cap; error shows it with `%q`. O4: by design one HTTPS third party decides the published address; a custom `service` URL is any https host. Not a candidate, noted. |
| DNS reply (RFC 2136) | O4/O7: candidate 2. |
| Link addresses from `ip -j` (`links_linux.go`) and prefix view | O6 holds: new fields are bool/uint32; `valid_life_time` max 4294967295 fits. O4: candidate 7. Prefix view is written by a privileged component; not followed further. |
| `ddns-state.json` | O3 holds: 0600 through `writeFileAtomic`; errors inside are post-redaction (candidate 3). O6 holds: unreadable file starts empty (then everything is sent again once; cost, not access). |
| CLI `andaru ctl ddns update ID` | O1 holds: ID regex plus `ddn_` prefix before it enters the path. |

### Interpreting points

| Point | Verdicts |
|-------|----------|
| Custom URL template (`custom.go:165`) | O1 holds for structure: every value goes through `url.QueryEscape`, so no value can add `/ ? # @ :`; scheme is re-checked after expansion; userinfo and fragment refused at validation. Values are not re-scanned for placeholders. |
| Custom headers (`custom.go:174-180`) | O1 holds: values checked for CR/LF, and Go's transport refuses invalid values; names are schema-limited; `Host`, `Content-Length`, `Transfer-Encoding` set here are ignored by Go. Two names differing only in case are applied in random order (nit). |
| Custom body (`custom.go:154-163`) | O1 holds for JSON (`json.Marshal` escaping) when `Content-Type` is JSON. For any other type, form-encoded included, values go in raw: see "Outside my lens". |
| `success.regex` | O1 holds: values pass `regexp.QuoteMeta`. O6 holds: RE2, 256-byte pattern, 64 KiB subject. |
| Provider API URLs (`api.go`) | O1 holds: `PathEscape`, `url.Values.Encode`, `%d`. |
| DuckDNS query | O1 holds: `url.Values`. Token is in the URL; `unwrapURL` drops the URL from errors. |
| DNS message (`rfc2136.go`) | O1 holds: names validated by `ddnsName`/`ddnsHostname`; algorithm enum, unknown one stops. |
| Dial guard (`ddnsClient`, `dnsapi.PublicOnly`) | O1/O4 holds: checked on the dialed address after resolution, so rebinding does not pass; proxy disabled; `Unmap` handles mapped IPv4. Residual: the box's own public addresses count as public; noted, not new. `allowPrivateAddress` lifts the guard only for Custom. |
| Notification subject and detail | O1 holds: `notify.Subject`/`Detail` clean and cut; subject is the validated host name. |
| Topic to entry ID | O1 holds: outbound refuses `/` in the entry; engine uses it as a map key only. |
| Log lines | O3 holds for payloads (never logged); errors are post-redaction (candidate 3). |

### Restricted actions

| Action | Verdict |
|--------|---------|
| Read/write ddns config | O2 holds (`configuration.read` / `.write`). |
| Read status | `status.read`; candidate 8. |
| Update now | O2 holds; clears a stop hold, by intent, for `configuration.write`. |
| Receive jobs with credentials | **fails**: candidate 1; persistence: candidate 5. |
| Make andaru-outbound send requests | **fails**: candidate 1. |
| Report results to the engine | **fails**: candidate 1; candidate 6. |
| Event stream to browsers | holds: `streamFilters` carries only `config/head`, `apply/+` and the notification-changed topic. |

## 3. Outside my lens

- Custom body in a non-JSON content type (for example `application/x-www-form-urlencoded`) inserts secrets raw; the PR
  says each template is escaped for its context. A secret with `&` or `=` changes the form.
- Custom URL values are query-escaped even in the path (`+` for a space).
- Combined mode: `{ipv4}`/`{ipv6}` expand to an empty string when that family has no address in `all`; the request is
  still sent, and some providers then use the request's source or clear the record.
- Custom headers `Content-Type` in two spellings: which one decides the body escaping is random.
- A `ddns-state.json` that does not read starts empty, so every entry is sent again.
- Hash covers `name`, so a rename clears a stop hold and the published state.

## 4. Not checked

- `miekg/dns` v1.1.73 client source (module cache off-limits): whether an unsigned reply passes (candidate 2).
- Whether an add-on client may publish durably or consume durably on the token listener (candidate 1, scenario B).
- `bus.db` file mode, backup contents, lifetime of `bus.db.unreadable-*` copies (candidate 5).
- How the authorization layer answers a path with no route entry (assumed deny, pre-existing).
- `openapi.json`, man pages, `help.go`, tests, `audit` migration: read only for the route and action names.
- `secretWrite` value rules (length, control characters) and secret garbage collection after a replace drops a name.
- Nothing was executed.
