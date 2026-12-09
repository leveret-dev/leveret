<p align="center">
  <img src="assets/logo.svg" width="360" alt="Leveret logo">
</p>

# Leveret

A leveret is a young hare — small, fast, and born with its eyes open.

Leveret is a self-hosted, hybrid engine for private code reviews: the successor to
hosted AI review bots for teams that want reviews to run on their own infrastructure.
It combines a deterministic static-analysis layer, language-server navigation of
every checkout, a graded noise filter with durable memory, and adversarial agent
contracts — driven by the AI you bring (BYOAI: your harness, provider and model —
Claude Code, Codex, Grok Build or Antigravity, by API key or subscription). The
engine layer itself never calls an LLM, and Leveret operates no hosted analysis
service: reviewed-checkout analysis and provider credentials are never routed
through Leveret-operated infrastructure. The model provider you configure does
receive the prompts and source excerpts the runner sends it. An optional webhook relay, if you choose one, sees
webhook payloads and a scoped token (see [DESIGN.md](DESIGN.md)); self-hosting
without it involves no relay.

Priorities are working end-to-end reviews, accurate and actionable reports,
consequential defect recall with independent verification and beyond-diff evidence,
and honest coverage reporting. The target policy is no arbitrary file-count limits
by default, with optional client limits. Today the Java path on `main` still rejects
more than 2,000 files outside its configured roots; [#80](https://github.com/leveret-dev/leveret/pull/80)
removes that default and is not yet merged. Evidence-pack file-detail caps also
remain and must be evaluated against coverage quality, not service economics. See
[DESIGN.md](DESIGN.md#current-priorities-and-deployment-reality-owner-decision-2026-10-02).

## How a review works

```mermaid
flowchart TD
    D[/"📄 PR diff"/]:::gh
    S["🔍 scan<br>engines + delta vs base<br>+ profile + memory"]:::core
    R["🐇 review agent<br>five lenses,<br>cross-file blast radius"]:::agent
    V["⚖️ verification agent<br>refute or evidence,<br>three grades"]:::agent
    T[/"📋 tiered findings<br>+ walkthrough report"/]:::gh
    D --> S
    D --> R -- concerns --> V -- survivors only --> T
    S -- bounded post-walk leads --> V
    classDef gh fill:#6ea8fe,stroke:#3d6fd9,color:#111
    classDef tun fill:#ffc86b,stroke:#cc8f22,color:#111
    classDef core fill:#7ed6a2,stroke:#3d9e6a,color:#111
    classDef agent fill:#c9a0f5,stroke:#9059d1,color:#111
    classDef store fill:#9fd8e3,stroke:#4d9aab,color:#111
```

1. **Deterministic first pass.** Engines run only against what the change touches:
   semgrep (registry security + per-language rulesets, offline-capable), gitleaks
   (secrets over the commit range), shellcheck, ruff, actionlint, zizmor (workflow
   security), osv-scanner (lockfile CVEs), govulncheck (Go
   vulnerabilities the code can reach), typos, jscpd (duplication, corpus-gated),
   custom semgrep/ast-grep rule packs, and any SARIF-emitting command via profile
   `custom:` entries ([recipes](docs/recipes.md): psalm taint, hadolint, trivy, …).
   Custom entries run only in local scans: the App and the runner skip them and
   report them as not run, because they would execute the reviewed checkout's files.
   **Delta scanning** is on by default with a base ref: findings already present at
   the base tree are dropped as pre-existing — counted, never silent — with multiset
   identity (a *copy* of a known-bad line still surfaces), rename tracking, and
   surfaced base-pass failures.
2. **Accounted filter.** After discovery completes, surviving deterministic leads
   enter verification as one bounded, routed stream. Every supplied concern and lead
   ends as `actionable`, `priced-noise`, `false-positive`, or `dropped`; profile and
   memory suppression happens before routing. Nothing is silent: suppression,
   exact-mechanism deduplication, overflow IDs/bytes, verifier rationale, and
   publication state remain separate structured accounting.
3. **Memory that learns from humans.** `.leveret/memory.jsonl`, versioned in the
   reviewed repo: fingerprint verdicts (optionally anchored to a source line — the
   memory dies when the line changes) plus **conventions** — free-text rulings
   taught by maintainers via `learn`, injected into the agent prompts as repo case
   law, able both to suppress noise and to *raise* findings that violate them.
4. **Adversarial contracts.** The discovery walk runs five lenses (correctness and
   hostile inputs, contract conformance, test honesty, blast radius, and explicitly
   deferred leads triage) without deterministic lead material, and traces changed
   symbols to call sites *outside* the diff. After the walk, the verification agent
   tries to refute every concern and routed lead; claims it can neither refute nor
   ground in executed evidence are dropped, not published.
5. **Reporting.** Findings publish in importance tiers (`critical / major / minor /
   nit`, distinct from engine severity). Actionable in-diff findings become inline
   comments; the summary comment lists them in sight and collapses the rest: nits,
   out-of-diff findings with their stated correlation to the change, pre-existing
   defects adjacent to edited lines (reminders), and the review details (per-lens
   outcomes, clean included, per-file verdicts, the engine table, and the run
   environment). Internal telemetry such as post-walk lead metrics stays in the
   private audit trace.

## Ways to run it

**GitHub App (autonomous).** A self-hosted App layer receives PR webhooks, checks
out the head, runs the scan, drives the standardized runner,
and posts the review — inline comments plus walkthrough. The App holds only a GitHub
App key and webhook secret; model credentials live exclusively in the runner. Human
replies on findings feed `learn`. Getting started + diagram: [docs/app.md](docs/app.md).

**Standardized runner.** `leveret-runner` drives the review/verify contracts through
the vendors' own agent harnesses: Claude Code, Codex, Grok Build or Antigravity
(`--harness claude|codex|grok|antigravity`, default `codex`). Each harness runs with
its own system prompt and native read/search tools inside a locked-down container
(Docker or Podman; one image built with `npm run container:build`, each harness CLI
installed at its latest version by `leveret-harness install`), and
reaches Leveret's review tools over MCP. Models submit phase results through
`leveret_submit_phase`; assistant text is not parsed as JSON. The harness starts in a
working directory beside the checkout, with a per-run home holding only its own
login, so the checkout's own instruction files, settings, hooks, skills and MCP
configuration, and the host's, do not load. The container reaches the web but not
local networks; `--web off` (or `--web-agent <agent>=off`) leaves an agent only its
model provider, through an allowlist egress proxy, with the harness's web tools
off. You choose harness, model and effort (`review.harness` / `review.model` /
`review.effort` in the server configuration file, or the runner's `--harness` /
`--model` / `--effort`; defaults `codex`, the harness's own default model, and
`high`), and `review.routes` can name a harness per discovery leg.
Logins: API keys (`ANTHROPIC_API_KEY` or `CLAUDE_CODE_OAUTH_TOKEN`, `CODEX_API_KEY`,
`XAI_API_KEY`, `GEMINI_API_KEY`) or subscription login files (Codex `auth.json`,
Grok `auth.json`, the Antigravity profile token), copied into the container; a
rotated Codex copy is written back only when it names the same account.
**Subscription logins are supported at your own risk.** The harness can
read its own login inside the container; use limited or throwaway keys where
possible. Every walkthrough records the harness, model, sandbox, instruction hashes,
capabilities, tool metrics and token usage. A custom `LEVERET_RUNNER` remains the
bring-your-own-harness escape hatch. Reference: [docs/app.md](docs/app.md#runner-reference).

Autonomous reviews retain a private, owner-controlled audit trace by default:
per-attempt harness event logs, normalized runner events, App/scanner/subprocess
activity, exact failed output, checksums, and a verified zstd-or-gzip archive under
`LEVERET_DATA`. Raw content never enters default stdout. See
[Private audit traces](docs/app.md#private-audit-traces) for policy, retention,
export, security, and inspection controls.

**Interactive (MCP).** Register the server in any MCP-capable client and drive
reviews yourself — the served `review`/`verify` prompts arrive with your repo's
accumulated rulings substituted in (getting started + diagram:
[docs/interactive.md](docs/interactive.md)):

```sh
npm install && npm run build
claude mcp add leveret -- node /path/to/leveret/dist/server.js
```

MCP tools: `scan`, `ast_search` (structural search via ast-grep), `context`
(per-function complexity, churn, recency — prioritization signal, not findings),
`remember` (persist a graded verdict), `memory` (inspect the store), `learn`
(persist a human-taught convention); MCP prompts: `review`, `verify`.

## The reviewer toolbelt

The engines and structural indexes are capabilities of the reviewer, not the
reviewed repository. `leveret-serena install` puts them all in the `leveret-tools`
volume once: the scan engines (`semgrep`, `gitleaks`, `shellcheck`, `ruff`,
`actionlint`, `zizmor`, `osv-scanner`, `govulncheck`, `typos`, `jscpd`, `ast-grep`,
`lizard`) at pinned versions, release binaries checked against their SHA-256, and
Serena with its language servers and their toolchains, naming each server and its
license first. Every review mounts the volume read-only. Serena runs in its own
no-network container ([details](docs/app.md)), and each engine command runs in a
container of its own: no capabilities, a read-only root, only `/tmp` writable, the
checkout mounted read-only, and no network. Engines never run from the host's
`PATH`: without the volume (or a container runtime) each one reports `missing`.
Runtime downloads are refused.

semgrep's registry rule packs and osv-scanner's vulnerability databases are fetched
onto the volume at install time; re-run `leveret-serena install` to refresh them.
`govulncheck` is the one engine with network access: it downloads the reviewed
module's dependencies, and its container reaches only `proxy.golang.org`,
`sum.golang.org` and `vuln.go.dev`, through the same egress proxy as a review without
web access. Dependencies only reachable elsewhere (private modules) fail as an engine
error. It runs with `GOTOOLCHAIN=local`, `CGO_ENABLED=0` and `GOWORK=off`. It refuses
a checkout holding a symlink whose target is outside the repository, or a FIFO or
device, anywhere outside `.git`, and a `go.mod` with a local `replace` outside it. A
module whose `go.mod` asks for a newer Go than the volume's, or that needs a
`go.work` or a package made only of cgo files to build, fails as an engine error;
call sites in cgo files are not seen.

Before autonomous model work, Leveret warms one Serena symbol query per
detected installed language. Missing indexes fail closed by default; set
`LEVERET_REQUIRE_INDEXES=0` only for an explicitly degraded run.

Optional Java reference evidence requires the installed Inspect distribution,
cache-only artifacts, Linux Bubblewrap and `prlimit`, and paired
`LEVERET_INSPECT_JAVA_CONFIG` / `LEVERET_INSPECT_JAVA_CONFIG_SHA256` host values.
It supports one Java module with main/test sources, distinguishes exact
overloads and method-reference expressions, and reports unresolved or skipped
scope separately. A complete response is not proof a change is safe.
See [Inspect's supported host and configuration](inspect/README.md#internal-java-reference-worker).

```sh
npm test        # integration suite; exercises the real tools
```

## Repository layout

This is the canonical Leveret monorepo. Inspect is Leveret's JVM inspection
module; it retains an independent Gradle build:

| Path | Component | Toolchain |
|---|---|---|
| repository root (`src/`, `test/`, `docs/`, …) | Leveret: engine, MCP server, runner, GitHub App | Node.js, TypeScript, npm |
| [`inspect/`](inspect/README.md) | Inspect: Java classpath and checked method-reference evidence for Leveret | JDK 25+, Gradle wrapper |

With a hash-pinned host configuration outside the reviewed checkout, the
TypeScript reviewer calls Inspect's isolated JVM worker for exact Java method
references outside a pinned diff. Without it, the capability is reported
unavailable; structural matches do not become checked calls. Inspect has no
separate service or product lifecycle. Its original private history and
research are not imported into this public monorepo.

| Command | Runs |
|---|---|
| `npm run build` / `npm test` | TypeScript build / test suite (Leveret) |
| `npm run build:inspect` / `npm run test:inspect` | `./inspect/gradlew -p inspect build` / `test` |
| `npm run build:all` / `npm run test:all` | Both components, TypeScript first |

The JVM build requires JDK 25 or newer. `build:inspect` and `build:all` also run the
JVM tests, including Linux-only classpath oracles requiring Bubblewrap, Git, Maven,
JDK 21, and network access for cold fixture caches. See
[Inspect build prerequisites](inspect/README.md#build-and-test). Inspect can also be built from
`inspect/` with `./gradlew build`.

Once per clone, run `sh scripts/setup-hooks.sh` from the repository root to
configure Worktrunk. Inspect has no separate setup.

## Design and status

[DESIGN.md](DESIGN.md) holds the architecture and decisions: the three-grade
filter, memory and learnings, runner standardization, the GitHub App split, and the
validation benchmark that gates replacing a hosted review bot with Leveret.

## License

[AGPL-3.0-or-later](LICENSE).
