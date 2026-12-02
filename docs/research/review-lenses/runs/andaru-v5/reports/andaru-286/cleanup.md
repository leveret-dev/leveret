# andaru#286, lens `cleanup`: discovery report

Checkout `andaru-286`, `git diff base pr`. Nothing was run; every row rests on reading and `grep`. The pre-walk
subagent ran and its list was used as a head start (its entries 1, 2, 5 and 6 are confirmed below; the rest were
pointers). Paths are relative to the checkout.

## 1. Candidates

| # | Reach | Confidence | Where | What is wrong | Scenario | Consequence | Reasoning |
|---|-------|-----------|-------|---------------|----------|-------------|-----------|
| C1 | default | sure | `internal/acme/dns.go:120-121` | `acme.Public` is kept as a one-line wrapper over `dnsapi.Public` with no production caller. | `grep` for `Public(`: the only caller is `internal/acme/acme_test.go:415`. Production uses `dnsapi.Public` (`dnsapi.go:51`, `ddns/ddns.go:248`). | An exported production name exists only so an unchanged test compiles. The moved code (`Public`, `PublicOnly`, `Call`, `Zones`, `Relative`, the four zone lookups) has no test in its own package: `internal/dnsapi` has no `_test.go`. | Obligations 2 and 4. The PR body says "ACME imports them. Its tests are unchanged": the wrapper is the price of that. The test belongs with the code it tests. |
| C2 | default | sure | `internal/acme/dns.go:123-127` | Package variables `call`, `zones`, `relative` alias `dnsapi.Call`, `dnsapi.Zones`, `dnsapi.Relative`. | Every ACME call site still says `call(...)`, `zones(fqdn)`, `relative(...)`, while the same file already writes `dnsapi.Bearer`, `dnsapi.CloudflareZone`, `dnsapi.PorkbunKeys` directly. | Two spellings of the same function in one file, and three mutable package-level function variables where there were functions. `acme_test.go:444` tests `zones` through the alias. | Obligation 2: the earlier names survive as shims so the diff stays small. Mutable `var` aliases are also a latent test seam. |
| C3 | default | sure | `internal/ddns/ddns.go:114-119,131-137`, every provider's `Families()`, `internal/config/ddns.go:154,161-162,175-176` | The `Families()` method of the `Provider` interface, the exported `ddns.Families`, and the "This provider cannot update this family's records." branch serve no provider. | All seven providers return `(true, true)`. The only other answer, `(false, false)` for an unknown provider, cannot reach `validateDDNS`: the schema's `provider` enum refuses it first. | A whole capability mechanism (interface method ×7, exported function, validation branch, a line in the PR body's semantic checks) that no input can exercise, and that no test can cover except with a fake. | Obligations 1 and 5: generalisation for later providers ("the remaining pfSense providers, in later slices"). |
| C4 | default | sure | `internal/ddns/ddns.go:79,189` | `Result.At` is written by `Run` and read by nobody. | `grep '\.At\b'`: `coordinator.handle` (`engine/ddns.go:485,497`) stamps the family with its own `c.now()`, never `r.At`. | A field on the wire format between two services that carries nothing. Whoever reads the type believes the engine uses outbound's time. | Obligation 1: a value written and not read. |
| C5 | default | sure | `internal/config/ddns.go:275,303` | `DDNSFamily.Segment` is filled by `ddnsEntriesOf` and never read. | `grep '\.Segment\b' internal/engine/ddns.go` is empty; the engine uses `LinkID`, `LinkKind`, `PermanentMAC`, `LinkName`, `Delegated`, `Static64`. | Unused exported field. | Obligation 1. |
| C6 | default | sure | `internal/config/ddns.go:113-120,184` | `ddnsInterfaceID` returns `(netip.Addr, bool)`; its only caller discards the address. | `validateDDNS` writes `_, ok := ddnsInterfaceID(...)`; the engine parses the string again with `netip.ParseAddr` (`engine/ddns.go:253`) and handles a parse error that validation already excluded. | A return value nobody reads, plus a second parse with its own "the interface ID does not read" state on the status API that cannot occur. | Obligation 1. |
| C7 | default | sure | `internal/config/ddns.go:264-268`, `internal/engine/ddns.go:380,656` | `DDNSEntry.Unresolved` is built as a list of JSON paths (`"/ddns/"+e.ID+s.path`); only its length is read. | Both readers test `len(e.Unresolved) > 0`. | The path strings are computed and dropped; a `bool` serves. | Obligation 1 (value written, not read) and 5 (smaller construction). |
| C8 | supported | sure | `internal/ddns/rfc2136.go:27-30,47-53` | `TSIGAlgorithms` is exported and used only in its own package; the "unknown algorithm" stop branch cannot be reached. | The schema's `ddnsRFC2136Settings.algorithm` is an enum of the same five names. | Exported surface with no outside user; the same list kept in two places (map, `schema.json`, and again in `docs/dev/core-api.md`); a dead branch. | Obligations 1, 3. If `config` validated against the map the export would have a user; it does not. |
| C9 | supported | likely | `internal/config/ddns.go:202-204,225-226,246-254` | `decodeSettings` (strict decode with `DisallowUnknownFields`) and its two failure messages ("Expected the Custom provider's settings.", "Expected the RFC 2136 provider's settings.") duplicate what `schema.json` already enforces. | The schema binds `settings` per provider to a `$def` with `additionalProperties: false` and typed properties, and runs before `validateDDNS`. A document that passes it always decodes. | Dead validation branches and a helper whose strictness adds nothing. | Obligations 1, 3, 5. What would settle it: confirm every path into `validateDDNS` (`decodeDeclaration`) runs the schema first, including restore and migration of stored documents. |
| C10 | supported | likely | `internal/ddns/ddns.go:155-183,200-212`, `internal/engine/ddns.go:353-367,421-433` | The check source is written for both families, but only IPv4 can have one. | Schema: `ddnsIPv4.source` is `interface | check`; `ddnsIPv6.source` is `interface | host`; `ddnsIPv6` has no `service`. `CheckServices` is documented "the built-in IPv4 check services". | The IPv6 arm of `check`/`checkOne` (`familyOf` for IPv6 after a check, a `tcp6` check client, `LastCheck` reset for IPv6) is code no saved entry reaches. Likewise `validateDDNS`'s `Source == "host"` arm for IPv4. | Obligation 5: a generalisation the change does not state a need for. Reported as latent generality, not as a defect. |
| C11 | default | sure | `internal/ddns/custom.go:166-168` (also `:206-208`) | `customSend` re-checks the URL scheme and recompiles `success.regex` with "does not compile" handling at run time. | `CheckCustom` already refuses a non-http(s) URL and an uncompilable regex at save; placeholders are query-escaped in the URL and `QuoteMeta`-escaped in the regex, so expansion cannot change the scheme or break the pattern. | Two failure outcomes ("the URL is not a valid https URL", "the success regex does not compile") that no saved entry produces. | Obligation 5. Suspicion only that they are unreachable: a URL whose scheme part itself holds a placeholder parses differently before and after expansion; that would settle it either way. |
| C12 | default | sure | `internal/outbound/ddns.go:29-49` vs `internal/dnsapi/dnsapi.go:34-42` | `ddnsClient` builds by hand the client that `dnsapi.Client` was extracted to be. | Both: clone of `http.DefaultTransport`, `Proxy = nil` with the same comment, a 10 s dialer with `Control: PublicOnly`, a 30 s client, and the same "redirects are not followed" `CheckRedirect`. | The PR's stated reason for `internal/dnsapi` ("the public-only HTTP client … move here") is not used by the feature it was moved for; two copies of the redirect and proxy rules must now be kept in step. | Obligation 3. `dnsapi.Client` cannot take a local address or a forced family, so the smaller construction is a `dnsapi.Client` that takes the dialer. |
| C13 | default | sure | `internal/ddns/ddns.go:214-231,254-260`, `internal/ddns/duckdns.go:40-54`, `internal/ddns/custom.go:187-195`, `internal/dnsapi/dnsapi.go:100-123` | The "send one request, set `User-Agent: andaru-outbound`, strip the URL from a `url.Error`, read a bounded body" sequence exists four times; `unwrapURL` is a second copy of the unwrap inside `dnsapi.Call`. | Compare `checkOne`, `duckdnsSend`, `customSend` and `dnsapi.Call`. Three different body limits: 1024, `maxAnswer` (64 KiB), `maxProviderBody` (1 MiB). | A change to the redaction rule (the URL may hold a token) must be made in four places; `duckdnsSend` and `checkOne` depend on remembering `unwrapURL`. | Obligation 3. |
| C14 | default | sure | `internal/ddns/custom.go:109-114`, `internal/ddns/duckdns.go:32-37`, `internal/ddns/ddns.go:298-308` | The "one outcome for every family in `all`, stamped with its address" loop is written twice beside the `each` helper that does the same for `due`. | Read the three. | Small duplicate. | Obligation 3. |
| C15 | default | sure | `internal/ddns/ddns.go:95-111`, `internal/outbound/outbound.go:52-53`, `internal/outbound/ddns.go:82-85` | Two seams in production types exist only for tests: `Net.Endpoints` (its comment says "for tests") and `Service.DDNS`. | Production builds only `&ddns.Net{HTTP: ddnsClient}`; nothing sets `Endpoints` or `Service.DDNS` outside `_test.go`. | Test-only fields in production structs. `Service.DDNS` being a whole `*ddns.Net` also means a production caller could set `Endpoints`. | Obligation 4. Precedent exists (`acme.Issuer.Endpoints`, `Service.ACME`), so this follows the house pattern; reported because the lens asks. |
| C16 | default | sure | `internal/ddns/ddns.go:103-111` | `endpoint` has three lookups: the test override, `dnsapi.Endpoints`, then a map literal built on every call holding one entry, `duckdns`. | Read the function. | DuckDNS's base URL lives in a throwaway map instead of a constant or `dnsapi.Endpoints`; the provider list is split over two places. | Obligations 3, 5. |
| C17 | default | sure | `internal/ddns/api.go:44-46` with `internal/dnsapi/dnsapi.go:153-232` | `zoneErr` decides "bad credentials" by searching the error text for `"status 401"` / `"status 403"`. | The extracted `CloudflareZone`, `HetznerZone`, `DigitalOceanDomain`, `PorkbunDomain` drop the HTTP status that `Call` returned, so their new second caller recovers it from the message. | A stop answer (hold until the entry changes, notification at once) hangs on the wording of an error string in another package. Rewording `Call`'s `"status %d"` silently turns bad credentials into endless retries. | Obligation 5: the helpers were shaped for ACME's need and the second user works around it; returning the status is the smaller construction. Outside the lens it is also a fragility. |
| C18 | default | sure | `internal/engine/ddns.go:198-216` vs `internal/engine/fleet_local.go:186-197`, `internal/render/resolve.go:77-90`, `internal/generation/filter.go:130` | `ddnsAddresses.link` is a fourth copy of "declared link → kernel interface name". | The PR body says "Segments map to kernel names as in `fleet_local.go`": it is a copy, not a call. | The copies already differ: the renderer requires `LinkType == "ether" && Kind == ""`; this one requires only `Kind == ""`, takes the last match instead of refusing an ambiguous MAC, and falls back to the link's configured name when no MAC matches. | Obligation 3. See O3 for the behaviour the difference leads to. |
| C19 | default | sure | `internal/config/ddns.go:92-96` vs `internal/config/upnp.go:39-43` | `ipv6Uplink` is new, and the expression it wraps still stands inline in `anyUplink`. | `anyUplink`: `ipv4Uplink(d, s) || v6.Gateway != "" || v6.Mode == "dhcp6" || v6.Mode == "slaac"`. | The definition of "IPv6 uplink" exists twice in one package. | Obligation 3: `anyUplink` should now call `ipv6Uplink`. |
| C20 | default | sure | `internal/engine/ddns_api.go:17`, `cmd/andaru/ctl.go:42,118`, `internal/config/schema.json` (`ddnsID`), `internal/audit/model.go:363-364` | The `ddn_<uuid>` pattern is written out again in the engine handler. | The handler's own comment says the check exists for the audit target; `audit.validTarget` → `objectTarget(target, "ddn_")` already makes that check, and `updateNow` answers "not found" for anything that is no enabled entry. | Another copy of the UUID regex (the repository has about eight). | Obligations 3, 5. What would settle whether it is needed: whether `beginAudit` with an invalid target fails as 503 `AUDIT_UNAVAILABLE` instead of 404; if so the pre-check has a purpose and only the duplicate regex remains. |
| C21 | default | sure | `internal/engine/ddns.go:45-46` vs `internal/outbound/outbound.go:90` | `ddnsBackoff` restates outbound's backoff formula ("as andaru-outbound's") with a different index base. | Outbound: `min(5*time.Second<<min(n, 6), 5*time.Minute)`; engine: `min(5*time.Second<<min(max(n-1, 0), 6), 5*time.Minute)`. | Two copies of one policy that are already one step apart. | Obligation 3. |
| C22 | default | sure | `internal/outbound/outbound.go:207-219` | A failed dynamic DNS result publish is sent on the channel `aliasFailed`. | Read the new `ddns.Consumer` case. | The alias feed's failure channel now carries another feature's errors under its old name; the three ack bookkeeping blocks (`acks`, `aliasAcks`, `ddnsAcks`) are copies of one another. | Obligations 2 (a name that describes how things were) and 3. |
| C23 | default | sure | `internal/outbound/ddns.go:57,61`, `internal/engine/ddns.go:464` | The topic prefixes `"ddns-update/"` and `"ddns-result/"` are spelled as literals beside `ddns.Topic` / `ddns.ResultTopic`; `handleDDNS` also tests `HasPrefix(m.Topic, "ddns-update/")`, which the consumer's filter `ddns-update/#` already guarantees. | Read both. | Literal duplicated three times; one branch no delivery reaches. | Obligations 1, 3. |
| C24 | default | sure | `cmd/andaru/ctl.go:42` | The diff adds `ovp` to `objectIDPattern` along with `ddn`. | On `base`, `collections` already holds `vpn/openvpn` but the pattern lacks `ovp`, so `andaru ctl config get vpn/openvpn ovp_…` was refused as a usage error. | An unrelated OpenVPN CLI fix rides in a dynamic DNS PR, unmentioned in the body and (as far as I saw) untested here. | Obligation 6. Harmless, but it is not this change. |
| C25 | default | sure | `internal/audit/sqlite.go:191-195` | The function that now migrates v1–v4 to v5 is still `migrateAuditV2`, and the test file `migrate_v2_test.go` now tests the v5 constraint. | Read the edited comment. | Names that describe how things were three layouts ago; each layout bump edits the same misnamed function. | Obligation 2. Pre-existing drift that this change extends rather than causes. |
| C26 | default | sure | `internal/config/schema.go:48` | `s.objects = make(map[string]*jsonschema.Schema, 26)` keeps its size hint while the map literal gains a 28th entry. | Count the entries. | Stale constant; no behaviour. | Obligation 2, trivial. |
| C27 | default | likely | `internal/ddns/ddns.go:233-241`, `docs/dev/core-api.md` (Sources) | `checkOne` accepts a JSON `{"ip": …}` answer. | Both built-in services answer with the address alone (the `CheckServices` comment says so). Only a custom `service` URL could answer JSON. | A second answer format the change states no need for (the PR body lists none); it is documented, so it may be wanted. | Obligation 5. Keep or drop is a product call; reported for the later stage. |
| C28 | default | sure | `internal/ddns/api.go:253-258` | `cmpErr` turns a nil error into `errors.New("refused")` for Porkbun's `status != "SUCCESS"`; the name says nothing of that, and `apiFailed` then wraps it with `refused(status)` computed from a 200. | Porkbun answers 200 with `"status":"ERROR"`. | The outcome reads "porkbun: update the record: refused" and is never a stop answer, although the word matches the stop predicate's name `refused`. | Obligation 5 / naming; minor. |
| O1 (outside lens) | supported | likely | `internal/config/changes.go:1086-1165` (`resolveReferences`), `internal/config/schema.json` `ddnsIPv4.segment` / `ddnsIPv6.segment` | A `ddns` entry's `segment` accepts a local label (`segmentRef` allows `@label`), but `resolveReferences` has no `ddns` case. | One change set creates a segment with `localId: "wan"` and a dynamic DNS entry with `"ipv4": {"segment": "@wan", …}`. | The label is never replaced, so `validateDDNS` answers "Expected a segment of this configuration." and the whole change set is refused. Every other collection that names a segment resolves it. | A registration point the PR missed (the body lists schema, model, canonical form, changes, SQLite, secrets, views). Would settle it: a create of both in one `Changes` document. |
| O2 (outside lens) | supported | suspicion | `internal/audit/store_linux.go:616` (`probeDatabase`) | The probe accepts layout `LayoutVersion`, 1 or 2. With the bump to 5, a layout 4 database, the one every current installation has, no longer passes it. | Whatever calls `probeDatabase` (not traced) on an audit database not yet migrated. | "audit database application or layout mismatch" for a database that `Open` would migrate. Layout 3 was already excluded on `base`; this PR adds 4 to the excluded set. | The migration comment was updated ("v1 to v4") and this list was not. Would settle it: find `probeDatabase`'s callers and whether they run before the migrating open. |
| O3 (outside lens) | supported | suspicion | `internal/engine/ddns.go:198-216` | For an Ethernet link whose permanent MAC matches no observed interface, `link` falls back to the link's configured name and looks that up among kernel interfaces. | A NIC is removed or replaced; the link's user-given name equals some other kernel interface's name (for example a link the user named `eth0`). | The entry would publish another interface's address instead of reporting "the uplink is down". | Copied from `fleet_local.go`, where the fallback only labels a display row; here it selects an address to publish. Would settle it: whether link names can collide with kernel names in practice. |
| O4 (outside lens) | supported | likely | `internal/ddns/custom.go:106-114,127-141` | In `combined` mode the request is expanded from `all`; a family whose check failed, or that is waiting for an address, is absent, and its placeholder expands to the empty string. | Custom entry, `requests: combined`, URL `…?ip4={ipv4}&ip6={ipv6}`; the IPv4 check service fails while IPv6 is due. | The provider receives `ip4=` empty. Depending on the provider that clears the A record or sets it from the request's source. The same happens in `perFamily` mode for a template that names the other family. | `values[...]` of a missing key is `""`; nothing refuses a request whose template names an absent family. |
| O5 (outside lens) | latent | likely | `internal/engine/ddns.go:105-107,320,580-584` | `forced[id]` is cleared only when a job is published; `asked` is never pruned. | Update now on an entry whose secret is unresolved (`due` returns before `job`), or that is then disabled or deleted. | The force stays armed and fires later, when the entry becomes sendable, without anyone asking; `asked` keeps one time per ID for the life of the process. | Two maps written without a matching removal. |

## 2. Inventory

Verdict per obligation: 1 used, 2 nothing superseded remains, 3 exists once, 4 no test-only production code,
5 paid for by a stated need, 6 only the change. "ok" with the reason; otherwise the candidate.

### `internal/dnsapi/dnsapi.go` (new, moved from `acme/dns.go`)

| Unit | Users | Verdict |
|------|-------|---------|
| `Endpoints` | `acme.Issuer.endpoint`, `ddns.Net.endpoint` | 1 ok. 3: DuckDNS missing from it, C16. |
| `Client` | `acme.providerClient` only | 1 ok. 3: not used by ddns, which rebuilds it, C12. |
| `PublicOnly`, `Public`, `nonPublicPrefixes` | `Client`, `outbound.ddnsClient`, `ddns.checkOne` | ok; moved verbatim (compared with the removed lines). 2: wrapper left in acme, C1. No test in this package, C1. |
| `Call`, `maxProviderBody` | acme (via alias), ddns API providers, zone lookups | ok; verbatim. 3: three near-copies in ddns, C13. |
| `Zones`, `Relative` | acme (alias), `ddns.names`, `ddns.relativeOr` | ok. 2: aliases, C2. |
| `Bearer`, `PorkbunKeys` | acme and ddns | ok: two users each. |
| `CloudflareZone`, `HetznerZone`, `DigitalOceanDomain`, `PorkbunDomain` | acme and ddns | 1, 3 ok: extracted, one copy, both use it. Behaviour compared with the removed loops: same requests and same skip rules. 5: status dropped, C17. `CloudflareZone` takes `token` and rebuilds `Bearer` per call while both callers also hold `auth`: fine. |

### `internal/acme/dns.go` (shrunk)

| Unit | Verdict |
|------|---------|
| Removed `defaultEndpoints`, `publicOnly`, `nonPublicPrefixes`, `Public` body, `call`, `zones`, `relative`, four zone loops, unused imports | 2 ok: gone; no other file in the tree names `defaultEndpoints` or `publicOnly` (grep). |
| `Public` wrapper | C1. |
| `call`/`zones`/`relative` vars | C2. |
| Porkbun `answer` struct keeps `Status` | ok: still read by the create and delete calls below the lookup. |

### `internal/ddns`

| Unit | Users | Verdict |
|------|-------|---------|
| `Filter`, `Consumer`, `ResultFilter`, `ResultConsumer`, `JobType`, `ResultType`, `Topic`, `ResultTopic` | engine `socket_linux.go`, `engine/ddns.go`, `outbound` | 1 ok. 3: literals beside them, C23. |
| `IPv4`, `IPv6` | everywhere | ok. |
| `CheckServices` | `engine/ddns.go:424` | ok. 5: IPv4 only, C10. |
| `Job` fields `ID, Entry, Hostname, Provider, Settings, Secrets, IPv4, IPv6, Expires` | all read (`Entry` by `handleDDNS`'s topic check) | ok. |
| `Target` fields `Address, Check, Local, Last, Due` | all read in `Run`, `custom.Update` | ok. |
| `Result.Request`, `.IPv4`, `.IPv6` | engine `handle` | ok. `Result.At`: C4. |
| `Outcome` fields `Address, OK, Unchanged, Error, Stop` | engine `handle`, outbound log | ok. |
| `Net.HTTP` | all providers | ok. `Net.Endpoints`: C15. `Net.endpoint`: C16. |
| `Provider` interface, `providers` map | `Run` | ok. `Families()` + `Families`: C3. |
| `Run`, `familyOf`, `check`, `checkOne` | outbound | 1 ok. IPv6 check arm C10; JSON answer C27; request code C13. |
| `unwrapURL` | `checkOne`, `duckdnsSend`, `customSend` | C13. |
| `redact`, `snippet` | `Run`, error texts | ok: one copy each (no equivalent found in `aliasfeed`/`acme` by grep for `redacted`; not searched further). |
| `maxAnswer` | `custom.go` only | ok; three limits, C13. |
| `names`, `recordType`, `each`, `failed` | API providers | ok. `each` twin loops C14. |
| `APISettings`, `apiSettings` | four API providers | ok. `Proxied` read by Cloudflare only: stated need. |
| `refused`, `apiFailed`, `noZone` | API providers (`noZone` ×3; Porkbun writes its own) | ok. |
| `zoneErr` | four providers | C17. |
| `cmpErr` | Porkbun ×3 | C28. |
| `same` | four providers | ok. |
| `relativeOr` | Hetzner, DigitalOcean, Porkbun | ok: adds the apex case that `dnsapi.Relative` lacks (ACME names are never the apex). Not a duplicate. |
| `cloudflare`, `hetzner`, `digitalocean`, `porkbun` `Update` | `providers` | 3: compared with ACME's TXT create/delete in `acme/dns.go`; different endpoints and verbs, only the zone lookup is shared, and that is extracted. ok. |
| `CustomSettings`, `CustomSuccess`, `placeholder`, `CheckCustom` | `config.validateDDNS`, `custom.Update` | ok. Every settings field is read. |
| `pfsense` | `CheckCustom`, `customSend` | ok: stated need (`%IP%`). |
| `custom.Update`, `customSend` | `providers` | run-time re-checks C11; request code C13; twin loop C14. "unreadable settings" branch: defensive across the bus, kept as not a candidate on its own. |
| `DuckDNSDomain` | `config/ddns.go:151`, `duckdns.go` | ok. |
| `duckdns.Update`, `duckdnsSend` | `providers` | C13, C14. |
| `RFC2136Settings` | `config`, `rfc2136.go` | ok; all fields read. |
| `TSIGAlgorithms` | package only | C8. |
| `rfc2136.Update`, `rfc2136Send` | `providers` | ok. `Update` ignores `*Net`: stated (LAN server). |
| `go.mod`: `github.com/miekg/dns v1.1.73`, indirect `golang.org/x/net` | `rfc2136.go`, tests | ok: no other DNS library in `go.mod`; `x/net` is `miekg/dns`'s own requirement. |

### `internal/config`

| Unit | Users | Verdict |
|------|-------|---------|
| `ddnsEntry`, `ddnsFamily` and their fields | schema, `validateDDNS`, `ddnsEntriesOf` | ok; all fields read. |
| `ddnsSecretsOf` | `validateDDNS` | ok. Same secret names again in each provider's `job.Secrets[...]`: unavoidable split, noted. |
| `(*ddnsEntry).secrets`, `ddnsSecretFields` | `acmeSecrets`, `heldSecrets`, `secretFields`, `ddnsEntriesOf` | ok: the per-collection pair every secret-holding collection has. |
| `prepareDDNS` | `changes.go:659` | ok: stated need (`{}` keeps the stored secret). |
| `ddnsHostname`, `ddnsName` | `validateDDNS` | ok; two patterns that differ only in "at least two labels". No existing FQDN pattern found in `internal/config` by grep for a compiled host-name regex; other validators were not read one by one (see Not checked). |
| `ipv6Uplink` | `validateDDNS` | C19. |
| `ddnsStatic64` | `validateDDNS`, `ddnsEntriesOf` | ok. |
| `ddnsInterfaceID` | `validateDDNS` | C6. |
| `validateDDNS` | `decodeDeclaration` | 1 ok. Unsupported-family branch C3; settings decode branches C9; `len(e.Hostname) > 253` repeats the schema's `maxLength` (trivial). Uses existing `invalidText`, `httpsURL`, `anyUplink`, `ipv4Uplink`: reuse, ok. |
| `decodeSettings` | `validateDDNS` ×2 | C9. |
| `DDNSEntry`, `DDNSFamily` | engine | `Segment` C5; `Unresolved` C7; rest read. |
| `Store.DDNS`, `ddnsEntriesOf` | `newDDNSCoordinator` | ok. |
| One-line registrations: `acme.go` (`acmeSecrets`), `canonical.go`, `changes.go` (collections, `idPrefixes`, `objects`, prepare, label, `rewrite`, `owner`, `rebaseValidation`), `history.go` (`realized`), `model.go`, `schema.go` (kind map, `safePointer` fields, validator list), `secrets.go` (`heldSecrets`, `secretKind`, `secretFields`), `sqlite.go` (`ddnsDDL`, `additiveDDL`, `changeTables`, `changeTable`), `views.go` (`viewObject`, `publicSnapshot`), both secret schemas | each read by the generic machinery | 1, 3 ok: each mirrors the `vpn.openvpn` line beside it. Missing one: `resolveReferences`, O1. `schema.go:48` size hint C26. `ddnsDDL` is declared above `openvpnDDL` although its comment says "as openvpnDDL was": order only. |
| `schema.json` `$defs`: `ddnsID`, `ddnsIPv4`, `ddnsIPv6`, `ddnsCustomSettings`, `ddnsRFC2136Settings`, `ddnsAPISettings`, `ddnsCloudflareSettings`, `ddnsNoSettings`, `ddnsFields`, `ddnsStored`, `ddnsWrite`, `ddnsView`, three change operations, two collection properties | each `$ref`-ed from `ddnsFields` or the collection/operation lists | 1 ok: every `$def` is referenced. 3: overlaps Go checks, C8, C9. `safePointer` gained the field names of every provider setting and secret name; all appear in the schema. |

### `internal/engine`

| Unit | Users | Verdict |
|------|-------|---------|
| Constants `ddnsSource`, `ddnsFailures`, `ddnsPage`, `ddnsEvery`, `ddnsCheckEvery`, `ddnsJobFor`, `ddnsNowEvery` | coordinator | ok; each stated in the PR body. |
| `ddnsBackoff` | `failed` | C21. |
| `ddnsState`, `ddnsEntryState`, `ddnsFamilyState`, all fields | `schedule`, `observe`, `due`, `job`, `handle`, `status` | ok: each field is written and read (`Local` and `LastCheck` by the check path; `At`, `Error`, `Result` by status and by `job`'s retry test). |
| `ddnsCoordinator` fields | — | ok. `links`, `prefixes`, `publish`, `now` are function fields the tests replace; production sets each to a real function in `newDDNSCoordinator`, so they have a production value. Same shape as `aliasFeeds`. `forced`/`asked` lifetime: O5. |
| `nudge`, `run`, `load`, `save` | `socket_linux.go` | ok. `save` uses the existing `writeFileAtomic`. |
| `ddnsAddresses`, `read`, `link`, `own`, `host` | `schedule`/`observe` | `link` C18, O3. `host` re-parses the interface ID, C6. |
| `schedule`, `observe`, `due`, `job`, `handle`, `failed`, `tell`, `updateNow`, `status` | run loop, bus consumer, API | 1 ok. `tell`'s variadic `reason ...string` is an optional argument joined with `strings.Join`: a plain string would do (minor, not listed). `tell`'s guard `ok && was == raise && !raise` is `ok && !was && !raise`. |
| `ddnsStatus`, `ddnsEntryStatus`, `ddnsFamilyStatus`, `timePtr` | `status`, OpenAPI `DDNSStatus` | ok; `timePtr` has no existing twin in `internal/engine` (grep). Fields match `openapi.json`. |
| `ddns_api.go`: `ddnsStatusPath`, `ddnsAPIPrefix`, `ddnsID`, `ddnsAPI` | `api.go` route, `socket_linux.go` | 1 ok. `ddnsID` C20. |
| `api.go` `handlerDeps.ddnsAPI` + route, `config_api.go` collection list, `events.go` grants, `security.go` six routes, `socket_linux.go` wiring, `openapi.json` paths and schemas | — | ok: each has a user; grants match the topics used (`ddns-result/+` publish, `ddns-update/#` subscribe). |

### `internal/outbound`, `internal/host`, `internal/audit`, `cmd`, packaging, docs

| Unit | Users | Verdict |
|------|-------|---------|
| `maxUpdates`, `ddnsClient`, `handleDDNS` | `session` | `ddnsClient` C12; literals C23. |
| `Service.DDNS` | tests only | C15. |
| `session`: `ddnsAcks`, `ddnsDone`, `ddnsSlots`, two `select`/`switch` cases | — | 1 ok. C22. |
| `host.AddressStatus.Temporary`, `.Deprecated`, `.ValidLifetime`, `toolAddress` fields | `engine/ddns.go:238-242` | ok; tagged `json:"-"` so the links API is unchanged. |
| `audit.ActionDDNSUpdate`, `actionRules`, `validTarget`, CHECK constraint, `LayoutVersion = 5` | `ddns_api.go` | 1 ok. Names C25; probe list O2. |
| `ctl.go`: `ddn` in `objectIDPattern`, `collections`, `validChanged`, `ddns` status command, `ddns update ID`, envelopes `ddns` and `accepted` | CLI | ok. `ovp` C24. The `ddns update` check `MatchString && HasPrefix("ddn_")` is needed because the pattern is shared. |
| `help.go`, `andaru-ctl.8`, `andaru-outbound.8`, `andaru-outbound.service` description, `docs/dev/core-api.md` | — | 2 ok: old one-line descriptions of andaru-outbound are replaced in all three places (help, man page, unit); no text found that still says Andaru has no dynamic DNS (grep in `docs/dev`, `README.md` not exhaustively read). |
| Tests: `help_test.go`, `main_test.go`, `migrate_v2_test.go`, `system_api_test.go`, `config_integration_linux_test.go`, `outbound_test.go`, new `*_test.go` | — | 2 ok for the removed lines (counts and grant lists updated, nothing orphaned). New test files were not read line by line (Not checked). |

## 3. Outside my lens

- `engine/ddns.go:329-333`: for a deleted entry, state is dropped only once a "clear" notification publishes; if the bus refuses it, the entry's state is retried every minute forever. No mechanism traced beyond that.
- `engine/ddns.go:299-301`: each engine start publishes one "clear" notification per disabled entry (the `told` map starts empty). Cost only.
- `ddns/ddns.go:265`: `redact` skips secrets shorter than 3 bytes; a 1–2 character custom secret echoed by a provider reaches the status API. Probably deliberate.
- O1–O5 above carry a `file:line` and a scenario and are in the candidate table.

## Not checked

- Nothing was compiled or run; no reproduction of any row.
- The new test files (`internal/ddns/*_test.go`, `internal/engine/ddns_test.go`, `ddns_api_test.go`, `internal/config/ddns_test.go`, `cmd/andaru/main_test.go` additions) were not read for unused helpers or duplicated fixtures. Unexamined.
- `packaging/man/andaru-ctl.8` and `cmd/andaru/help.go` were read only as diff lines, not compared word for word with each other.
- `docs/superpowers/specs/2026-11-29-ddns-design.md` and the slice 1 plan were not compared with the code.
- `schema.json`: the DDNS `$defs` were read in full; the placement of the three operation variants and two collection properties was not checked against the neighbouring collections line by line.
- C9 and O2 need a caller trace that was not done (`decodeDeclaration`'s callers; `probeDatabase`'s callers).
- Whether `internal/config` already has a host-name validator equivalent to `ddnsHostname`/`ddnsName` was checked only by grep for compiled patterns, not by reading `acme.go`/`dns` validators.
- miekg/dns behaviour was not looked up; no candidate rests on it.
