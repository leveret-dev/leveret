<p align="center">
  <img src="assets/logo.svg" width="360" alt="Leveret logo">
</p>

# Leveret

A leveret is a young hare — small, fast, and born with its eyes open.

Leveret is a self-hosted, hybrid engine for private code reviews: the successor to
hosted AI review bots for teams that want reviews to run on their own infrastructure.
It combines deterministic change facts and guidance, language-server navigation of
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
by default, with optional client limits. Evidence-pack file-detail caps remain and
must be evaluated against coverage quality, not service economics. See
[DESIGN.md](DESIGN.md#current-priorities-and-deployment-reality-owner-decision-2026-10-02).

## How a review works

```mermaid
flowchart TD
    D[/"📄 PR diff"/]:::gh
    S["🔍 host facts<br>evidence pack +<br>guidance rules"]:::core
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

1. **Deterministic facts.** The host builds an evidence pack from what the change
   touches (file dispositions, project and workflow facts) and selects caveat cards
   and guidance rules for it. Leveret runs no static-analysis engines and no
   dependency vulnerability scanners: run those in your own CI.
2. **Accounted filter.** After discovery completes, the guidance rules' leads
   enter verification as one bounded, routed stream. Every supplied concern and lead
   ends as `actionable`, `priced-noise`, `false-positive`, or `dropped`. Nothing is
   silent: exact-mechanism deduplication, overflow IDs/bytes, verifier rationale, and
   publication state remain separate structured accounting.
3. **Memory that learns from humans.** `.leveret/memory.jsonl`, versioned in the
   reviewed repo: fingerprint verdicts plus **conventions** — free-text rulings
   taught by maintainers via `learn`, which the agents read as repo case law, able
   both to suppress noise and to *raise* findings that violate them.
4. **Adversarial contracts.** The discovery walk runs five lenses (correctness and
   hostile inputs, contract conformance, test honesty, blast radius, and explicitly
   deferred leads triage) without deterministic lead material, and traces changed
   symbols to call sites *outside* the diff. After the walk, the verification agent
   tries to refute every concern and routed lead; claims it can neither refute nor
   ground in cited code are dropped, not published.
5. **Reporting.** Findings publish in importance tiers (`critical / major / minor /
   nit`). Actionable in-diff findings become inline
   comments; the summary comment lists them in sight and collapses the rest: nits,
   out-of-diff findings with their stated correlation to the change, and the review
   details (per-lens outcomes, clean included, per-file verdicts, and the run
   environment). Internal telemetry such as post-walk lead metrics stays in the
   private audit trace.

## Ways to run it

**GitHub App (autonomous).** A self-hosted App layer receives PR webhooks, checks
out the head, builds the evidence pack, drives the standardized runner,
and posts the review — inline comments plus walkthrough. The App holds only a GitHub
App key and webhook secret; model credentials live exclusively in the runner. Human
replies on findings become learnings. Getting started + diagram: [docs/app.md](docs/app.md).

**Local mode (no App).** For an AI plan that is personal and cannot back an
organization-wide bot, one server on your own computer reads the repositories you name
as one GitHub account (yours, or one kept for Leveret) and reviews their pull requests
on a push, a review request or an `@<login> review` comment. It publishes as that
account, or leaves each review as a pending draft for you to edit and submit, and serves
an MCP endpoint through which local agents ask for reviews. No webhook, public URL or
App is needed. Getting started: [docs/local.md](docs/local.md).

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
possible. Every review's run configuration, kept on the host, records the harness, model, sandbox, instruction hashes,
capabilities, tool metrics and token usage. A custom `LEVERET_RUNNER` remains the
bring-your-own-harness escape hatch. Reference: [docs/app.md](docs/app.md#runner-reference).

Autonomous reviews retain a private, owner-controlled audit trace by default:
per-attempt harness event logs, normalized runner events, App/subprocess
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

MCP tools: `context` (churn and recency — prioritization signal, not findings),
`remember` (persist a graded verdict), `memory` (inspect the store), `learn`
(persist a human-taught convention); MCP prompts: `review`, `verify`.

## The reviewer toolbelt

The language servers are capabilities of the reviewer, not the reviewed repository.
`leveret-serena install` puts Serena with its language servers and their toolchains
in the `leveret-tools` volume once, naming each server and its license first. Every
review mounts the volume read-only, and Serena runs in its own no-network container
([details](docs/app.md)). Runtime downloads are refused.

Before autonomous model work, Leveret warms one Serena symbol query per
detected installed language. Missing indexes fail closed by default; set
`LEVERET_REQUIRE_INDEXES=0` only for an explicitly degraded run.

```sh
npm test        # test suite
```

## Repository layout

This is the canonical Leveret monorepo.

| Command | Runs |
|---|---|
| `npm run build` / `npm test` | TypeScript build / test suite |

Once per clone, run `sh scripts/setup-hooks.sh` from the repository root to
configure Worktrunk.

## Design and status

[DESIGN.md](DESIGN.md) holds the architecture and decisions: the three-grade
filter, memory and learnings, runner standardization, the GitHub App split, and the
validation benchmark that gates replacing a hosted review bot with Leveret.

## License

[AGPL-3.0-or-later](LICENSE).
