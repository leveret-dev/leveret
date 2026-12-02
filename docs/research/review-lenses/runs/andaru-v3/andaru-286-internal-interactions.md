# andaru#286 — lens: internal-interactions (discovery)

Nothing was run; every verdict is from reading `git diff base pr` and the other side in the checkout.

## 1. Candidates

| # | Impact | Reach | Sure? | Where | What is wrong |
|---|--------|-------|-------|-------|---------------|
| C1 | High | default (upgrade) | likely | `internal/audit/model.go:21` (`LayoutVersion = 5`) against `internal/audit/store_linux.go:616` (`probeDatabase`), unchanged | An existing audit database at layout 4 is refused before the migration can run. |
| C2 | High | hostile / supported (an add-on with bus grants) | sure (lists), likely (effect) | `internal/addon/manifest.go:1135-1146`, `internal/bus/addons.go:28-37`, both unchanged | The add-on forbidden-topic lists do not name `ddns-update` or `ddns-result`. |
| C3 | Medium | supported (restore without secrets) | likely | `internal/config/changes.go:1447-1484` (`heldUnresolved`), with `changes.go:696` and `internal/config/ddns.go:71-84` | An entry whose secret a restore left unresolved cannot be saved again without setting every secret. |
| C4 | Medium | supported (batch changes with `localId`) | likely | `internal/config/changes.go:1086-1180` (`resolveReferences`), unchanged; schema `ddnsIPv4/ddnsIPv6.segment` is `segmentRef` | `@label` segment references in a ddns entry are accepted by the schema and never resolved. |
| C5 | Medium | default | likely | `internal/engine/ddns.go:530-554` against `internal/notify/notify.go:236-250, 363-375` and `internal/engine/deliveries.go:23-52` | Every failure from the third on re-sends the notification to all channels, about every 5 minutes, without end. |
| C6 | Medium | supported (saved, not applied) | suspicion | `internal/engine/socket_linux.go:144` (`store.DDNS`), `internal/config/ddns.go:291-310`, `internal/engine/ddns.go:198-216` | The segment-to-link mapping comes from the saved head, the addresses from the live system. |
| C7 | Low | default until PR 1b | sure | `internal/engine/ddns.go:35` (`ddnsPage`) against `web/src/Shell.tsx:79-80, 313-314, 426` | The notification links to `/services/ddns`, a route the web UI does not have. |
| C8 | Low | supported | sure | `internal/config/schema.go:111` (`safePointer` field list) | `secrets` is missing from the list, so schema errors under `/secrets/...` lose their path. |
| C9 | Low | default | likely | `internal/config/ddns.go:316-328` (hash) against `internal/engine/ddns.go:293-298` | The hash covers name and description, so a rename starts the entry over. |
| C10 | Low | default | suspicion | `internal/engine/ddns.go:293-298` against `:541-565` | A changed entry resets its failures but leaves its raised notification standing. |
| C11 | Low | supported | suspicion | `internal/engine/ddns.go:198-216` against `internal/engine/fleet_local.go:88`, `internal/render/resolve.go:88` | The Ethernet match drops the `LinkType == "ether"` condition its two models carry. |
| C12 | Nit | default | sure | `internal/engine/openapi.json`, `createDDNSEntry` | Its description is OpenVPN's, copied. |
| C13 | Low | supported (`bootc rollback`) | suspicion | `internal/config/model.go:377`, `internal/config/schema.json` | A new top-level `ddns` key is stored without a schema-version bump. |

### C1 — audit layout 5 locks out a layout 4 database

- **Scenario:** a box running the base build has `audit.db` with `user_version=4`. It boots this PR's image.
- **Path:** `openDatabase` (`store_linux.go:451`) calls `probeDatabase` for an existing file first.
  `probeDatabase` accepts `version == LayoutVersion`, `1` or `2` only. With `LayoutVersion = 5`, version 4 returns
  "audit database application or layout mismatch".
- **Outcome:** `audit.Open` fails. `serveEngine` (`socket_linux.go:103`) and `reset` (`reset_linux.go:275`) both call
  it. The migration at `store_linux.go:524` (`version >= 1 && version < LayoutVersion`) would handle 4, but is never
  reached.
- **Why the tests pass:** `migrate_v2_test.go` builds a version 2 database, and `migrate_v1_test.go` a version 1.
  No test opens a version 3 or 4 file.
- **Reasoning:** on base, `LayoutVersion = 4` made version 4 pass the probe. The bump alone changes that. Version 3
  had the same hole on base, so the probe list was already stale; this PR moves the hole onto the current layout.
- **Would settle it:** open a store created by base with this build (root needed), or a test that sets
  `user_version=4` with the v4 DDL.

### C2 — add-ons are not kept off the ddns topics

- **Facts that must agree:** `events.go:67` grants `ddns-update/#` and `ddns-result/+` to andaru-outbound. The two
  add-on lists (`forbiddenBusPublish`/`forbiddenBusSubscribe` in `addon/manifest.go`, and their "defense-in-depth
  mirror" in `bus/addons.go`) name `delivery`, `alias-fetch`, `alias-result`, `acme-order`, `acme-result`. Neither
  was extended.
- **Scenario A (read):** an add-on manifest asks `subscribe: ddns-update/#`. `validAddonFilter` allows it. The job
  (`ddns.Job`, `ddns.go:45-58`) carries `Secrets` in plain text: API tokens, the TSIG key, Custom credentials. It is
  published durable, so a live subscriber gets each one.
- **Scenario B (forge a job):** an add-on publishes `ddns-update/<id>`. `handleDDNS` (`outbound/ddns.go:54-115`)
  checks only the topic, `job.Entry`, the type, the ID and the expiry. A Custom job with `allowPrivateAddress` then
  makes andaru-outbound send a chosen request to a chosen host, the LAN included.
- **Scenario C (forge a result):** an add-on that saw the job ID publishes `ddns-result/<id>`. `handle`
  (`engine/ddns.go:456`) trusts it: a false "published" stops updates; a `stop` holds the entry.
- **Reasoning:** the ACME design names this exact step for its own topics; the ddns design (line 131) says the job
  holds the resolved secrets "as notification" jobs do, and delivery is in both lists.
- **Would settle it:** `validAddonFilter("addon.x", "ddns-update/#", false)` and the manifest validator on the same
  filter.

### C3 — a restored entry cannot be edited

- **Scenario:** restore a backup without secrets. Each ddns secret reference is `{secret, unresolved: true}`.
  The operator replaces the entry (to disable it, rename it, or change the host name), echoing the reference back,
  or writing `{}`.
- **Path:** `prepareDDNS` turns `{}` into `secretRefMap(before.Secrets[name])`, which keeps `unresolved: true`.
  In `prepareChangesWithCatalog`, `ddns` is in `unresolvedLabel` (added by this PR), so `heldUnresolved(before[key],
  path, name)` decides. `heldUnresolved` has cases for IPsec, OpenVPN, WireGuard, ACME, PKI, channels and add-ons.
  It has none for `*ddnsEntry`, and falls to `return false`.
- **Outcome:** `VALIDATION_FAILED … "A dynamic DNS secret must be set or exist."` The same write works for an
  OpenVPN instance.
- **Would settle it:** a config test: a state with an unresolved ddns reference, then a replace that echoes it.

### C4 — `@label` segment references are not resolved

- **Scenario:** one changes batch creates a segment with `localId: "wan2"` and a ddns entry with
  `ipv4.segment: "@wan2"`. `segmentRef`'s pattern accepts `@wan2`.
- **Path:** `resolveReferences` switches on the collection. `dhcp`, `virtualAddresses`, `upnp`, `vpn.*` and others
  resolve their segment fields; there is no `ddns` case.
- **Outcome:** `validateDDNS` reports "Expected a segment of this configuration." for a reference the schema
  invites. If any path skipped that check, `@wan2` would be stored.
- **Would settle it:** a `prepareChanges` test with the two operations.

### C5 — a failing entry notifies every channel on every retry

- **Path:** `failed` calls `tell(e, st, true, reason)` whenever `st.Failures >= 3`. `tell` returns early only for a
  repeated clear (`!raise`); a repeated raise is always published. The detail is `"The last %d updates failed…"`,
  so it differs each time. `notify.raise` reports a change when severity, subject, detail, link or requires differ,
  and `apply` returns `send = change`. `deliverNotifications` then publishes a job per enabled channel.
- **Scenario:** a provider is down, or andaru-outbound is stopped ("andaru-outbound did not answer" counts as a
  failure). Backoff caps at 5 minutes. Email, Pushover and the rest get a message about every 5 minutes (every
  3 minutes plus backoff in the no-answer case) until it recovers: some 250 a day per entry.
- **Other side's precedent:** `aliasFeeds.tell` has the count in its subject too, but an alias retries on
  `refreshSeconds`, not on a 5-minute cap. The delivery job ID is `event ID : channel`, and each raise is a new
  event, so andaru-outbound's "sent once" guard does not merge them.
- **Would settle it:** the coordinator test with a real `notify.Layer` and a counting `Deliver`.

### C6 — saved mapping, live addresses

- **Difference from the model:** `aliasFeeds` is given `savedAndLive(stateDir, store)`. The coordinator is given
  `store.DDNS`, the saved head only. `DDNSFamily.LinkID/LinkKind/PermanentMAC` come from the saved segment's link.
- **Scenario:** the operator saves a change that moves segment S from link A to link B, or swaps two uplinks'
  links, and has not applied it (or the apply is rolled back). `nudge` runs on save. `own()` reads link B's global
  address, which on the live system belongs to another segment.
- **Outcome:** the entry publishes another network's address until the apply. For a `host` source, `Delegated` and
  `Static64` are read from the saved segment while `a.delegated` is keyed by the live interface.
- **Reasoning against:** the PR body says entries "take effect when saved". That covers the entry, less clearly the
  topology under it.
- **Would settle it:** a decision on intent; then a coordinator test with a saved head that differs from live.

### C7 — the notification's link

- `validate` in notify accepts any in-app path. The web UI's route table has `/services/upnp` only, and
  `<Route path="*">` redirects to `/`. "Open" on a ddns notification lands on the dashboard until PR 1b ships.
  The same link goes out in channel messages.

### C8 — `secrets` missing from `safePointer`

- Checked by script: of every property name under the `ddns*` definitions, only `secrets` is absent from the list.
  `safePointer` stops at the first unknown token. A schema error at `/operations/0/value/secrets/apiToken/set` is
  reported at `/operations/0/value`. Custom secret names and header names are free text and stop the path too
  (that part is by design of the list).

### C9 — a rename republishes and lifts a hold

- `ddnsEntriesOf` hashes `json.Marshal(e)`, which includes `identity` (name, description) and `enabled`.
  `schedule` replaces the state when the hash differs. Renaming an entry, or editing its description, clears
  `Published`, `PublishedAt` (so `forceAfter` restarts), `Failures`, `NextTry` and `Held`, and sends an update.
  The body says a stop answer holds "until its hash changes"; a description edit satisfies that.
  Toggling `enabled` off and on does the same.

### C10 — stale notification after a change

- On a hash change the state is replaced with `Failures = 0`, but no clear is published. If the changed entry then
  fails once or twice, the old notification stays, with the old host name and count, until a success or the third
  failure. A changed entry that is disabled is cleared (`tell(e, st, false)`).

### C11 — Ethernet match is looser than its models

- `fleet_local.go:88` and `render/resolve.go:88` require `LinkType == "ether" && Kind == ""`. `ddnsAddresses.link`
  requires only `Kind == ""` and takes the last match. A kindless non-Ethernet device reporting the same permanent
  address would win. I found no such device in the tree; hence suspicion.

### C13 — rollback to the older image

- `store_linux.go:164` refuses a head whose `schemaVersion` is newer. `ddns` is added at the same schema version.
  The older engine's schema has no top-level `ddns`; whether it refuses the head depends on its
  `additionalProperties`, which I did not read on base. `docs/dev/core-api.md:414` lists `bootc rollback` as
  supported. Earlier additive collections (`upnp`) may share this; if so it is pre-existing practice.
- **Would settle it:** decode a declaration holding `ddns` with base's `decodeDeclaration`.

## 2. Inventory

Obligations: O1 consumers of a changed property; O2 same job elsewhere; O3 facts that must agree; O4 other
settings and features; O5 shared storage and state.

| Altered thing | What differs | Consumers read | Verdict |
|---|---|---|---|
| `audit.LayoutVersion` 4→5, CHECK list, `validTarget` | Constant; DDL | `openDatabase`, `probeDatabase`, `migrateAuditV2`, `verifySchema`, `reset` | **O3 fails: C1.** `verifySchema` holds: it compares against the same `layoutObjects`. `validTarget` holds: `ddn_` case added, tested. |
| Bus grants (`events.go:67`), new topics | Two filters each way | `bus.Open` grants, `Declare`, outbound `Consume`, engine `Consume`, add-on validators, web `streamFilters` | **O2/O3 fail: C2.** O1 holds for outbound: grants match `ddns.Filter` and `ResultTopic`. Web stream holds: `streamFilters` returns fixed topics, never `ddns-*`. O5 holds: `prune` drops events once every cursor has passed; no deadlock, since `Bus.Publish` does not hold a lock the consumer loop needs. |
| Durable job with secrets | Secrets reach `bus.db` | ACME (non-durable on purpose), delivery (durable with credentials) | O2: differs from ACME, matches delivery, and the ddns design says so. Not a candidate; noted under "Outside my lens". |
| `host.AddressStatus` (+3 fields, `json:"-"`), `toolAddress` | New fields; struct no longer JSON round-trips them | `fleet_local.mapLocalAddresses`, `apply_gates.go:123`, `realize.go:617,671`, `filter.go:122`, `offloads_linux.go:124`, `cmd/andaru/realize.go:407` | O1 holds: no consumer compares `LinkStatus` values for equality (searched `DeepEqual`, `slices.Equal`, `maps.Equal`), so a counting-down lifetime changes nothing. JSON output is unchanged by `json:"-"`. O4: iproute2 prints `valid_life_time` within uint32 and the flags as booleans; a non-conforming value would fail `ParseLinks` for every consumer (not checked against a real `ip`). |
| `acme/dns.go` → `dnsapi` | Code moved | `Issuer.providerClient`, four providers, `acme.Public` callers | O1 holds, read line by line: same condition for the public-only dialer, same error texts (`"cloudflare: find the zone: %w"` and the rest), same 404/400 handling, same body limit, same endpoints. |
| `config` collection `ddns` | New collection | `collections`, `idPrefixes`, `objects`, `rewrite`, `owner`, `rebaseValidation`, `changeTable`, `changeTables`, `additiveDDL`, `secretKind`, `secretFields`, `heldSecrets`, `acmeSecrets`, `viewObject`, `publicSnapshot`, `normalizeDeclaration`, `schemas`, `realized`, `resolveReferences`, `heldUnresolved`, `checkResolvedReferences`, `safePointer`, ctl lists, `config_api.go` route list, OpenAPI enums | **O2 fails: C3 (`heldUnresolved`), C4 (`resolveReferences`), C8 (`safePointer`).** The rest hold: each list has the entry. `checkResolvedReferences` omits ddns on purpose (no apply); the coordinator waits on `Unresolved` instead. `SameRealization` holds: ddns secrets never enter `RealizationInput.Secrets`, and `realized` drops `ddns`. `acmeView` holds: paths `/secrets/<name>` resolve in a map. |
| Backup secret schemas | Kind enum +`ddns` | `secretKind`, backup/restore validation | O3 holds: both schema files and `secretKind` agree. |
| Engine wiring (`socket_linux.go`) | New coordinator, nudges, consumer | Save hook, `apply/+` subscriber, shutdown order | O5 holds: `nudge` is non-blocking; `run` stops on `lifetime`; `handle` and `schedule` share one mutex. **O4: C6** (saved head only). |
| Notifications from `ddns` | New source and key | `notify.validate`, `raise`, `deliverNotifications`, `passes`, web route table | **O1: C5, C7, C10.** `validate` holds: topic matches source, capability is in the catalog, link is a path. Channel `sources` is free text, so no list to extend. |
| State file `ddns-state.json` | New file in the state directory | Reset (`wipe` removes the whole tree), restore | O5 holds for reset. After a restore the state is kept per ID and hash: an entry restored unchanged keeps its record; a changed one starts over (C9 shows how wide "changed" is). |
| `api.go` routing, `security.go`, `openapi.json` | Three routes | Contract test, `TestStatusRoutesNeedStatusRead`, capability table | O3 holds: the three places agree and the tests count them. **C12** (text only). |
| `outbound.go` session | New consumer in the shared session | Delivery and alias consumers | O5 holds: a ddns publish failure ends the session through `aliasFailed`, as an alias failure does; own slots (4), own ack order. |
| `ctl.go` (`objectIDPattern` +`ovp`, `ddn`) | Pattern wider | `validChanged`, `validObject`, get/replace/delete, order | O1 holds: every use also checks a prefix or a collection. `ovp` fixes OpenVPN IDs as a side effect. |
| systemd unit, man pages, `go.mod` | Text; one dependency | Unit sandbox | O4 holds by reading: `AF_INET/AF_INET6` are allowed, UDP and TCP need no capability, no output hook in the rendered filter (searched `hook output`: none). `miekg/dns` under `MemoryDenyWriteExecute` and the syscall filter: unexamined. |

## 3. Outside my lens

- The job with plain-text secrets is durable in `/var/lib/andaru/bus.db` for up to the retention; ACME chose the opposite.
- `redact` skips secrets shorter than 3 bytes, and the provider's error text reaches `status.read` holders and channels.
- RFC 2136 has no public-only guard and no `allowPrivateAddress` switch; Custom has both.
- IPv4 `interface` source publishes the first global-scope address, RFC 1918 and CGNAT included.
- `handle` drops a result whose entry's hash changed, so the provider may hold an address the state does not record.
- `ddnsBackoff` comment says "as andaru-outbound's"; not compared.

## 4. Not checked

- Nothing was executed: C1, C3, C4, C5 are read, not reproduced.
- Base's `additionalProperties` at the declaration root (C13).
- Real `ip -d -j address show` output for `temporary`, `deprecated`, `valid_life_time`.
- `PlaceView.Interface` being the kernel name `ddnsAddresses.host` looks up (`prefixview.go:87`, read only at the call site).
- PPPoE: whether the session's address sits on the `pp…` device `KernelName` names.
- Provider files `api.go`, `custom.go`, `duckdns.go` and their tests, the new test files, `help.go`, `ddns_test.go` in config: skimmed or unread; they alter no existing behaviour.
- `miekg/dns` under the unit's sandbox.
- Web tests and generated types against the changed OpenAPI.
