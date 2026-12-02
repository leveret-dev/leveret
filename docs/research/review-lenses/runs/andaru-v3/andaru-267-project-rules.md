# andaru#267 — lens: project-rules (discovery stage)

Nothing was run. All verdicts come from reading `git diff base pr` and the surrounding code.

## 1. Candidates

### C1 — Audit layout raised 3 to 4 without the fixture of the previous layout
- Impact: Medium. Reach: default (every box that upgrades has a layout 3 audit log). Confidence: likely.
- Where: `internal/audit/model.go:21` (`LayoutVersion = 4`), `internal/audit/store_linux.go:524`, `internal/audit/migrate_v2_test.go:17-57`.
- Rule: `docs/superpowers/specs/2026-11-22-settings-across-andaru-versions-design.md:7` ("the current engine must load settings of every schema version a release ever wrote") and `:58` ("One fixture per released schema version of each store (the configuration, the account database, the audit log and the backup formats), loaded by the current engine in a test. A change that raises a schema version adds a fixture of the previous one."). `docs/dev/core-api.md:216` points to that design.
- What is wrong: the change adds no layout 3 fixture and no test that opens a layout 3 audit database. It instead rewrites the existing v2 test: the synthetic "v2" DDL is now cut through `'upnp.mappings_cleared'`, and the database is stamped `user_version=2`. No test stamps `user_version=3` or holds layout 3 rows (`certificate.*`, `acme.*`, `vpn.*`).
- Scenario: a box on the previous release has a layout 3 audit log with `vpn.ipsec.initiated` rows. It upgrades. The only path that handles it is the widened branch `version >= 1 && version < LayoutVersion`, which no test enters with `version == 3`. A defect there makes `Open` fail, and the engine does not start.
- Reasoning: reading `migrateAuditV2`, the rebuild looks version-independent, so the migration probably works. The rule asks for the proof, and it is absent.
- Settles it: a test that builds the layout 3 DDL (current DDL minus `'upnp.mappings_cleared'`), inserts a v3-only action, sets `user_version=3`, and opens it.

### C2 — Tests the design lists for this change are missing: boot, audit, change attribution, IPv6-uplink listener
- Impact: Low. Reach: default. Confidence: sure (absence), each item below.
- Rule: the change's own design, `docs/superpowers/specs/2026-11-28-upnp-natpmp-design.md`, section "Testing".
- Missing:
  - "`internal/generation`: start, unchanged-content no-op, restart on change, stop on removal, **boot**". `internal/generation/upnp_test.go` has no boot case. `bootUPnP` (`internal/generation/upnp.go:49`) and its call in `internal/generation/boot.go:228` are untested. The fake in `realize_test.go` accepts `systemctl start --no-block andaru-upnp.service`, but no test reaches it.
  - "`internal/engine`: status and clear handlers, capability gates, **audit**". `internal/engine/upnp_api_test.go:22` builds `upnpAPI` with a nil `audits`, and `beginAudit` records nothing for a nil store (`internal/engine/acme.go:855`). No test asserts that a clear writes `upnp.mappings_cleared`, that a failed restart ends as `failure`, or that an unavailable audit store answers 503 without restarting. The handler test also calls the handler directly, so the `configuration.apply` gate on the clear route is asserted only by the route table (`security.go:124`), not by a request that lacks it.
  - "`internal/config`: validation table tests for every rule above, canonical defaults, **change attribution**". `internal/config/upnp_test.go` has no test of `owner()` or `resolveReferences` for `upnp` (`changes.go:1104`, `:1158`), nor of a `replace`/`delete` operation on the singleton through `prepareChanges` (`changes.go:835`). Rules without a table row: a listen segment that is an uplink of the other family (`anyUplink`, IPv6 gateway, `dhcp6`, `slaac`), listen segments sorted by canonical form, and the 16/64/bitrate bounds from the schema.
- Scenario: `bootUPnP` regresses (wrong unit name, or the call is dropped from `Boot`); miniupnpd does not come back after a reboot and no test fails.

### C3 — No CI check that miniupnpd accepts the rendered `miniupnpd.conf`
- Impact: Low. Reach: default. Confidence: suspicion (the rule is a stated convention, not an imperative).
- Where: `scripts/ci/root-tests.sh:8` (the `dnf install` list has no `miniupnpd`), `internal/render/tools_integration_linux_test.go` (`TestServiceGoldensPassTheirTools` untouched), `.github/workflows/ci.yml:169` comment: "They run where the image's packages are: Fedora's nftables, Kea and Unbound. A missing tool fails."
- What is wrong: the other rendered service configurations (Kea, Kea6, Unbound, nft) are checked by their own tool in the root suite. The new file is checked only by string assertions and a golden. The PR body's "Verification" names a manual run in a Fedora container. `TestUPnPInNamespace` loads `upnp.nft` and hand-written rules; it never starts miniupnpd and never reads the rendered file.
- Scenario: a later change renders an option miniupnpd 2.3.10 rejects (the PR itself found `friendly_name` is not compiled in). CI stays green and the daemon exits in a restart loop on the box.
- Settles it: whether the maintainers treat "service goldens pass their tools" as required for a new rendered service.

### C4 — Image smoke check not extended for the new package and unit state
- Impact: Low. Reach: default. Confidence: suspicion.
- Where: `scripts/ci/image-smoke.sh:35` (package list), `:68-75` (unit states); `image/Containerfile:44`, `:84`; `image/files/usr/lib/systemd/system-preset/10-andaru.preset:20`.
- Rule: `ci.yml` image job, "Proves the Containerfile still builds, lints and passes the smoke checks"; the smoke script's own comment "First boot applies presets to every unit; the states above must survive that."
- What is wrong: the PR body promises that the image "installs `miniupnpd`, keeps Fedora's `miniupnpd.service` disabled, and ships `andaru-upnp.service` and `/usr/share/andaru/upnp.nft`". The smoke script asserts none of the four. Precedent is mixed: `openvpn` is in the package list, `strongswan` and `wireguard-tools` are not.
- Scenario: Fedora's package changes its preset or a later edit drops the `disable` line; the stock `miniupnpd.service` starts with `/etc/miniupnpd` scripts beside Andaru's unit, and the image job still passes.

### C5 — `realized()` not taught that a disabled UPnP service renders nothing
- Impact: Low. Reach: supported (a saved, disabled service). Confidence: suspicion.
- Where: `internal/config/history.go:537-600` (untouched by the diff).
- Convention there, in its comments: "A disabled route renders nothing…", "A disabled WireGuard interface or peer, IPsec connection or OpenVPN instance renders nothing, names and descriptions are not rendered". The design says the same of UPnP: "A disabled service renders nothing".
- Scenario: an administrator edits the ACL of a disabled UPnP service and saves. `realized()` keeps the whole `upnp` object, so the saved head differs from the live realization and the UI shows "Saved changes are not applied yet", although the apply would change no file.
- Settles it: read `realized()`'s callers (`SameRealization`) and try the scenario.

### C6 — Schema version left at 4 for a field older engines of schema 4 refuse
- Impact: Medium. Reach: supported (image rollback after saving `upnp`). Confidence: suspicion; the design declares it additive and earlier slices (IPsec, OpenVPN, routes) did the same.
- Where: `internal/config/model.go:17` (`schemaVersion = 4`, unchanged), `internal/config/model.go:376` (new `UPnP` field), `internal/config/schema.json` (`additionalProperties: false`).
- Rule: settings design `:17`, "every breaking change raises it, even one that keeps the document's shape", and its "Downgrades" section: the fall-back to an older saved version triggers only on "a head of a schema newer than it knows".
- Scenario: save `upnp` on this release, roll the image back. The older engine sees a schema 4 head, so `fallBack` does not engage; decoding rejects the unknown `upnp` field ("unknown fields … are rejected", `core-api.md:175`) and the store is refused instead of falling back.
- Settles it: whether the owner counts an additive collection as "breaking" for the downgrade path.

### C7 — No navigation test for the new "Services" group
- Impact: Nit to Low. Reach: default. Confidence: sure (absence).
- Where: `web/src/Shell.tsx:252`; `web/src/Shell.test.tsx` and `web/src/App.test.tsx` untouched.
- Rule: `docs/superpowers/specs/2026-11-21-web-ui-shell-design.md` call 11, "the shell renders only the navigation the capabilities allow, and routes".
- What is wrong: no test asserts that the entry appears with `configuration.read`, is hidden without it, or that `/services/upnp` routes to the screen. `UpnpScreen.test.tsx` mounts the screen directly.

### C8 — Audit operation ID of a UPnP clear is prefixed `pki-`
- Impact: Nit. Reach: default. Confidence: sure.
- Where: `internal/engine/upnp_api.go:71` reuses `beginAudit` (`internal/engine/acme.go:862`, `opID := "pki-" + …`).
- The prescribed helper is used, which is right; its hard-coded prefix now labels a UPnP event as PKI in the audit log.

## 2. Inventory

Rule sources read: `README.md`; `docs/dev/core-api.md` (lines 1-230 and 661-800 in full, headings for the rest); `docs/research/web-ui-foundation.md`; `docs/superpowers/specs/2026-11-21-web-ui-shell-design.md`; navigation calls of `2026-11-21-web-ui-dashboard-design.md`; rules and downgrade sections of `2026-11-22-settings-across-andaru-versions-design.md`; `2026-11-28-upnp-natpmp-design.md`; `.github/workflows/ci.yml`; `scripts/ci/root-tests.sh`, `image-smoke.sh` (partly); `web/eslint.config.js`, `web/package.json`; `.shellspec`.

| # | Rule (source) | Applies to | Verdict |
| --- | --- | --- | --- |
| R1 | CI gates: `go vet`, `go vet -tags=integration`, `go test`, `-race` (`ci.yml`) | all Go | Not run. Nothing in the diff looked uncompilable. |
| R2 | Root integration suites, artefacts beside binaries (`ci.yml:150-175`) | `ci.yml`, `root-tests.sh`, `upnp_integration_linux_test.go` | Holds: `upnp.nft` is installed to `$art`, `ANDARU_TEST_UPNP_NFT` is passed, `UPnPInNamespace` is in `-test.run`. |
| R3 | "A test that would skip for a missing tool fails here" (`root-tests.sh:3`) | `TestUPnPInNamespace` | Holds: it needs only nft and the lab tools already installed. See C3 for the tool it does not use. |
| R4 | shellcheck + POSIX `sh` (`ci.yml` shell job, `.shellspec`) | `scripts/ci/root-tests.sh` | Holds: the edit adds an environment prefix and a pattern alternative only. |
| R5 | Image builds and passes smoke (`ci.yml` image job) | `Containerfile`, preset, `tmpfiles.d`, unit, `upnp.nft` | Unit is covered by the `andaru-*.service` COPY glob; preset and `systemctl disable` agree. Smoke not extended: C4. |
| R6 | Web gates: `eslint --max-warnings=0`, `tsc --noEmit`, vitest, build (`ci.yml`, `package.json`) | `web/src/**` | Not run. `upnpEdit.ts` exports no components; `UpnpScreen.tsx` exports one component. |
| R7 | Dependencies pinned, none added without need (`core-api.md:7`, foundation doc) | `go.mod`, `package.json` | Holds: neither file changed. |
| R8 | Wire contract: HEAD on GET resources, 405 with `Allow`, shared error envelope, `no-store` (`core-api.md:108`) | `upnp_api.go`, `openapi.json` | Holds: handler answers GET/HEAD, 405 with `Allow`, uses `writeError`/`writeJSON`. |
| R9 | OpenAPI is the served contract (`core-api.md:72`) | `openapi.json`, `config_integration_linux_test.go` | Holds: three paths added with the same response sets as `dns` and IPsec; contract test table updated. |
| R10 | Version-checked writes, `If-Match` (`core-api.md:159`) | `config_api.go`, `api.ts`, `ctl.go` | Holds: `upnp` joins the singleton route, `"upnp.<version>"` in the client and `ctl`. |
| R11 | Unknown fields, nulls rejected; schema bounds (`core-api.md:173`) | `schema.json`, `schema.go` | Holds: `additionalProperties: false` at each level; `safePointer` field list extended with every new name. |
| R12 | Engine writes only inside its state and runtime directories; privileged steps through `andaru realize` (`core-api.md` "How it is built") | `upnp_api.go`, `socket_linux.go`, `cmd/andaru/upnpstatus.go` | Holds: temp file in `stateDir`, `writeStatusFile` with a filename pattern, `readFileNoFollow`, `runBounded`. |
| R13 | Prescribed helpers for a realize verb: arity table, argument validation, reset-in-progress list, help text, man page (surrounding code; `manpage_test.go` enforces man = help) | `realize.go`, `help.go`, `packaging/man/*.8`, `main_test.go` | Holds by reading: all five places updated; man text matches the help lines. Man test not run. |
| R14 | Prescribed registration of a singleton: `singletons`, `objects`, write path, `resolveReferences`, `owner`, change table and DDL, schema map, validators, canonical form | `internal/config/*` | Holds for every listed site. `realized()` not updated: C5. |
| R15 | Audit action registration: constant, `actionRules`, `validTarget`, DDL CHECK, layout version, migration | `internal/audit/*` | Registration holds. Fixture rule not met: C1. |
| R16 | Route capability table (`security.go`) and status-route test | `security.go`, `system_api_test.go` | Holds: four entries, count 16 to 18. |
| R17 | Loading test: a raised schema version adds a fixture of the previous one (settings design `:58`) | audit layout 3 to 4 | Not met: C1. Configuration schema not raised: C6. |
| R18 | Every breaking change raises the schema version (settings design `:17`) | `model.go` | Suspicion: C6. |
| R19 | Tests the design lists (UPnP design "Testing") | config, render, generation, engine, web | Render and web items present. Boot, audit, change attribution missing: C2. |
| R20 | Navigation: entry only with a capability, only once its page exists; pages never split into tabs (shell call 3, dashboard calls 1-2) | `Shell.tsx`, `UpnpScreen.tsx` | Holds: `visible: canReadChanges`; sections are stacked `Paper`s, no tabs. "Services" is a group the foundation doc names. |
| R21 | Page states: loading, empty, read-only, API error, connection lost, stale-version conflict (shell call 9, foundation) | `UpnpScreen.tsx` | Holds by reading: `Loader`, off state, `Fieldset disabled={!canWrite}`, error alerts gated on `connected`, `remoteChanged` notice, base version kept for the save. |
| R22 | Never convey state by colour alone; explicit labels (foundation) | `UpnpScreen.tsx` | Holds: badges carry text (Enabled, Disabled, Running, Stopped); buttons have text or `aria-label`. |
| R23 | Static theme, no injected `<style>`, no responsive style props (shell call 14) | `UpnpScreen.tsx` | Holds: no object-valued style props (`cols={{…}}` and the like). |
| R24 | Shell tests: navigation by capability, and routes (shell call 11) | `Shell.test.tsx`, `App.test.tsx` | Not extended: C7. |
| R25 | Local assets only, no CDN (foundation) | web | Holds: no new asset or import outside the pinned packages. |
| R26 | Supervision: engine unit's stop never flushes firewall rules; realizer asks only for what it needs (`core-api.md` "Supervision") | `andaru-upnp.service` | Not the engine unit. Its `ExecStopPost` removes only `table inet miniupnpd`. No verdict beyond that. |
| R27 | Documentation accompanies a feature (`core-api.md` has a section per feature, with design link) | `docs/dev/core-api.md`, design doc | Holds: section added with a design link. The "Wire contract" table has no UPnP row, as it has none for the VPN routes. |
| R28 | Teardown removes what a generation ran (`ownership.go` `Teardown`) | `generation/upnp.go` | Holds: `Teardown` goes through `settle`, which calls `r.upnp(from, keep)` and stops the unit. No reset test, unlike `internal/reset/ipsec_linux_test.go`; the design does not list one. |

## 3. Outside my lens

- An ACL `description` is rendered as a comment into `miniupnpd.conf` (`internal/render/upnp.go:163`), so editing only a description changes the file's digest, restarts miniupnpd and drops every mapping.
- `image/files/usr/share/andaru/selinux/andaru.cil` labels `/run/andaru-ipsec` and `/run/andaru-openvpn` for their daemons; `/run/andaru-upnp` gets no label and `image-smoke.sh` has no `matchpathcon` check for it. Whether miniupnpd runs confined on Fedora CoreOS decides if it can read its file.
- `/run/andaru-upnp` is `0755` where the sibling runtime directories are `0700` (`packaging/tmpfiles.d/andaru.conf:13`).
- An older engine opening a layout 4 audit database takes the "layout mismatch" branch: an image rollback after this upgrade may leave the engine unable to start.
- `clearMappings` runs the status verb and may answer 409 before the actor check and before the audit intent (`internal/engine/upnp_api.go:60-68`).
- `andaru-upnp.service` has no sandboxing directives; not compared with the sibling units.
- `TestUPnPLifecycle`'s "unchanged file" assertion matches by prefix (`systemctl restart andaru-upnp`), while the real command is `systemctl restart --no-block andaru-upnp.service`; the prefix never matches, so that assertion cannot fail for a restart.

## 4. Not checked

- No gate was run: Go vet/tests, the man page test, eslint, typecheck, vitest, shellcheck, the image build.
- `docs/dev/core-api.md` lines 230-660 and 800 onward were read by heading only (backups, factory reset, network preview, per-feature sections, lab qualification records).
- `docs/research/extension-contract.md`, `.github/workflows/release.yml` (only grepped for the smoke and root-test steps), `scripts/ci/image-smoke.sh` lines 1-60 beyond a grep.
- `web/src/upnpEdit.ts`, `web/src/screens/UpnpScreen.test.tsx` bodies, `internal/render/upnp.go`, `internal/render/testdata/upnp.*`, `internal/generation/upnp.go` from line 76 (status parsing).
- Backup and restore paths for the new singleton (`backup_linux.go`, `restore_linux.go`, `lan_closure.go`): grepped only; they appear to handle singletons generically, not confirmed.
