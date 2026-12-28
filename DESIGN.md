# leveret — design

Goal: a production-grade replacement for CodeRabbit's review capability, built as
composable layers an agent (Claude Code or any MCP client) drives, instead of a hosted
black box. The benchmark for "works" is defined at the bottom; until it passes, leveret
changes nothing in the repos it reviews.

## Why CodeRabbit catches more than a naive LLM reviewer

From its published architecture, four pillars matter:

1. **Deterministic first pass** — a fleet of static analyzers, linters, secret and
   dependency scanners runs before any LLM sees the diff, producing grounded leads.
2. **Structural context** — a dependency-aware code graph traces changed symbols to
   call sites *outside* the diff; AST-level matching grounds pattern claims.
3. **A verification filter** — a second agent cross-checks every proposed comment and
   silently drops anything it cannot verify. Low false-positive rate is the product.
4. **Memory** — learnings per PR thread, per repo, and per organization suppress
   re-raising what was already priced and encode repo conventions.

leveret replicates each pillar with local, inspectable pieces:

| Pillar | leveret component |
| --- | --- |
| Deterministic first pass | removed 2026-12-14 (see below): the evidence pack and guidance rules remain; analyzers and dependency scanners belong in the client's own CI |
| Structural context | Serena language servers for definitions and references, exposed through fixed Leveret tools over MCP. Serena starts in its own no-network container from the installed language-server volume and warms one symbol query per detected language before model work. |
| Verification filter | three-layer filter pipeline (below) ending in a verification agent |
| Memory | in-repo, versioned finding-verdict store + `remember` tool |

## Repository and component boundary

`leveret-dev/leveret` is the canonical monorepo. This document describes the TypeScript
review engine.

## Static analysis and execution removed (owner decision, 2026-12-14)

Production data from 149+ runs showed the deterministic tooling added almost nothing:
about 120 scan leads produced no actionable verdict, the `static-analysis` lens made one
solo minor finding in 46 runs, the Java inspector (Inspect) was never configured, and
`leveret_probe` backed 52 of 6,218 published major/minor findings. Leveret therefore no
longer ships the engine registry (semgrep, gitleaks, shellcheck, ruff, actionlint,
zizmor, osv-scanner, govulncheck, ast-grep, jscpd, typos), the `scan` and `ast_search`
tools, the `static-analysis` lens, Inspect and `leveret_java_references`, or the
`leveret_probe` sandbox. Dependency CVE scanning moves to the client's own CI. The
sections below that describe those pieces are kept as the record of what was tried;
old run records that contain their events still render.

## Evidence so far (2026-08-20, v0.1 probe)

Scanning a real 15-commit range of pfBlockerNG produced 27 findings, all shellcheck,
all in one shellspec file the target repo deliberately excludes from shellcheck:

- 25/27 false positives by construction (SC2016 single-quoted `$1` for an inner
  `sh -c`; SC2329 functions invoked through the shellspec DSL's string indirection).
- 2/27 technically true but inert (SC2162 `read` without `-r` on a fixture fifo that
  can never carry a backslash).
- 0/27 actionable.

Conclusion: raw engine output is unusable as review comments, and — the sharper
lesson — a binary real/false-positive filter is not enough. The SC2162 pair is *true*
and still must not be posted. Findings need three grades.

## The three-grade filter

Every lead ends in exactly one grade:

- **`actionable`** — true, in scope, worth a comment. Surfaced with evidence.
- **`priced-noise`** — technically true, but the repo has (or now makes) a considered
  decision that fixing it buys nothing. Dropped from output, **recorded with its
  rationale** so the pricing is auditable and never re-litigated.
- **`false-positive`** — the claim is wrong (tool cannot see intent, DSL indirection,
  allowlisted value). Dropped, recorded so it never resurfaces.

Three layers assign grades, cheapest first; each layer only passes down what it
cannot decide:

1. **Profile (deterministic, per repo)** — `.leveret.yml` in the target repo:
   per-engine path scopes (e.g. shellcheck only under `src/`, `scripts/`), severity
   floors, rule suppressions — each entry carrying a `reason:`. Kills whole noise
   classes for free. Suppressions are never silent: `scan` reports counts of what the
   profile dropped and why (a truncated report must not read as "clean").
2. **Memory (deterministic lookup)** — fingerprint match against the repo's verdict
   store. A previously graded finding whose anchor line is unchanged auto-applies its
   stored grade; a changed anchor invalidates the match and the lead falls through to
   layer 3 (code moved — the pricing may no longer hold).
3. **Verification agent (LLM, adversarial)** — for surviving leads plus everything the
   review agent proposes: refute-or-evidence. A claim it cannot ground in executed
   evidence (command + output) or cited code is dropped. It assigns the final grade
   and writes new memories for grades 2 and 3, so the expensive path runs at most
   once per finding class.

## Memory design

Repo-scope memory lives **in the reviewed repo**, versioned and reviewable —
`.leveret/memory.jsonl`, one entry per graded finding class:

```json
{"fp": "shellcheck/SC2016/tests/shell/**", "grade": "false-positive",
 "reason": "shellspec specs pin literal $(...) command text; single-quoted $1 is the inner sh -c's positional parameter",
 "anchor": null, "author": "verifier-agent", "confirmedBy": "andrebrait",
 "created": "2026-08-20", "lastApplied": "2026-08-20"}
```

- **Fingerprint** (`fp`): `engine/rule/path-or-glob`. Class-wide entries use globs
  (grade applies to the rule in that subtree); instance entries pin a file plus an
  `anchor` — the hash of the trimmed matched line — so the memory dies with the code
  it priced instead of suppressing a future, different occurrence.
- **Scopes**, mirroring CodeRabbit's three: thread scope is the PR conversation
  itself (no store needed); repo scope is the file above; org scope (shared
  conventions across repos) is a later import layer, not MVP.
- **Provenance**: entries record who graded (agent or human) and human confirmation
  when given ("won't fix" reply on a PR comment is a confirmation event).
- **Human feedback is a memory *source*, not just a confirmation** (CodeRabbit
  parity, 2026-08-21): CodeRabbit builds its learnings primarily by mining the
  maintainer's replies to its own comments — corrections, "we do X here", scope
  rulings — not only its own verdicts. leveret needs the same ingestion path: a
  reply on a posted finding (or an explicit teach flow) becomes a memory entry with
  the human as author, carrying more authority than an agent-graded one. Agent
  verdicts decay and get GC'd; human-taught entries persist until a human retires
  them.
- **Promotion**: when instance entries for the same rule pile up under one subtree,
  the verifier proposes a profile entry or a glob memory — recurring pricing should
  become one line, not N.
- **Hygiene**: `lastApplied` enables garbage collection of memories that stopped
  matching anything; stale pricing is deleted, not hoarded.
- **Memories vs CodeRabbit learnings (gap analysis, 2026-08-21).** Fingerprint
  entries are the *suppression half* of learnings only: mechanical, drop-only, and
  invisible to the review agent. Learnings additionally generalize (free text in the
  reviewer's prompt matches novel findings) and teach (a learned convention RAISES
  findings). Closing the gap, in order: (1) inject the `reason` prose of in-scope
  memories into the review/verify prompts — the reviewer reviews *with* the repo's
  accumulated rulings, and the LLM supplies fuzzy generalization for free; (2) add a
  second entry kind, `convention` — fingerprint-free teaching text ("this repo
  invokes Python only through uv run"), sourced from `learn`, usable both to
  suppress and to raise; (3) keep fingerprints as the cheap exact tier that runs
  before any LLM sees anything.

## MCP surface (target)

- `scan {repo, base|files, engines?}` — as today, plus: applies profile + memory
  layers, returns leads **with grades already attached where decidable**, and a
  suppression report (`dropped: N by profile rule X / memory fp Y`).
- `ast_search {repo, pattern, lang, paths?}` — unchanged; also the verifier's
  grounding tool for "every call site shaped like this" claims.
- `remember {repo, fp, grade, reason, anchor?}` — persists a verdict to the repo
  store. Called by the verification agent (and by a human-driven session adopting a
  "won't fix" decision).
- `memory {repo, query?}` — list/inspect entries, surface promotion candidates.
- `learn {repo, thread}` (planned, priority over further benchmarking — owner,
  2026-08-21) — ingest human feedback into memory: given a posted finding and the
  human replies to it, extract the ruling (wrong / won't-fix-here / convention) into
  a memory entry authored by the human. Two feeders: live PR threads on leveret's own
  findings, and **historical mining** — where a leveret replay finding matches a
  CodeRabbit finding in an old PR, the full comment history already contains the
  maintainer's ruling on it; ingest that same feedback, giving leveret the identical
  training signal CodeRabbit received.

(Superseded 2026-12-14: `scan` and `ast_search` are removed; see above.)

Deliberately not wrapped: LSP diagnostics (client surface), shell probes (the driving agent already executes commands — leveret
never needs its own sandbox because the agent *is* the sandbox).

## Deployment modes and conversational state (owner decisions, 2026-08-21)

**Both modes ship.** GitHub Actions is the canonical zero-infrastructure path for a
FOSS self-hostable reviewer: `on: pull_request` replaces the webhook (GitHub
delivers events to its own runners), a workflow file is the whole install, and a
self-hosted runner keeps model credentials at home with no inbound port (it polls
outbound). The webhook App server remains the always-on option for hosts that want
App identity and instant reviews — and reachability is part of that offering, not
the user's puzzle: the docs first-class relay/tunnel setups (smee.io for testing,
cloudflared or similar for production) so webhook mode works from a NAT'd box with
no exposed port. Both are thin entries over the same
scan/runner/renderer internals. Known shared wart: fork PRs get a read-only token —
punted for MVP.

**Audit sessions are evidence, not resumable conversation state.** The standardized
runner persists the normalized harness events of every phase and attempt beneath the
host-owned audit run; a harness keeps a session's transcript only in the run's private home, for a resume after
a limit within the same phase. It stays there until the container is removed, so phases that share a container could
read it. It never discovers sessions from the reviewed checkout. A
future per-PR conversation store may restore only trusted owner storage, re-verify,
then route a human ruling into `learn`; audit artifacts remain untrusted evidence and
are never automatic learning input. Cache eviction must still degrade to a fresh
review.

## Reporting (product decision, 2026-08-21)

Findings publish in **importance tiers** — `critical / major / minor / nit` — a
review judgment assigned by the verification agent, deliberately distinct from the
engines' mechanical `severity`. Inline comments group by tier, most severe first;
nits are not posted inline.

Beside the inline findings, every review leaves a **walkthrough summary comment**
(the CodeRabbit-style report of work done, not just defects found). Actionable
findings stay in sight; nits, out-of-diff findings, reminders, and the following
review details sit in collapsed `<details>` blocks (revised 2026-12-09):

- per-lens outcomes — every lens listed with its result, clean included;
- per-file verdicts for every changed file: `findings / considered-fine /
  not-examined (why)`;
- the run environment. (The engine table, suppression tallies and reminders were
  removed with the engines on 2026-12-14.)

**Out-of-diff findings are a first-class category**: defects in untouched code that
correlate with the change (a consumer of an altered contract, for example). The
reviewing agents are not asked to search untouched code for them (revised
2026-12-09); one they find while tracing the change's blast radius is still
reported. They carry `scope:
"out-of-diff"` plus a stated `correlation`, render in their own summary section
(GitHub cannot inline them on the diff), and are never dropped merely for being
outside the diff. Distinct from *reminders*: reminders are pre-existing mechanical
engine findings adjacent to changed lines; out-of-diff findings are agent-discovered
and correlation-driven.

The principle throughout: the report shows **what was checked**, not only what was
found — a clean review must be distinguishable from a shallow one. The model emits
one structured verify object (`report` + `verdicts` + `coverage`); deterministic
code combines it with `ScanResult` and renders PR comments, walkthrough Markdown,
benchmark tables, or future HTML. The model never reformats the same result for
each presentation surface.

## Distribution: GitHub App + BYOAI (product decision, 2026-08-21)

leveret ships as a **GitHub App** — install on a repo, PRs get reviewed, findings
arrive as review comments with an interactive thread — while staying **BYOAI**: the
model and its credentials are the user's, and every review runs on infrastructure
the user controls. Leveret operates no hosted analysis service. The two
requirements compose by splitting the app in half:

- **The App layer** owns GitHub plumbing only: webhook receipt, check runs, posting
  review comments, reading thread replies (the `learn` feed). It holds a GitHub App
  key and nothing else — no model keys, no code storage.
- **The runner layer** does the review: checks out the diff, runs the deterministic
  engines, drives the review/verify agents against the user's provider (Anthropic or
  OpenAI key, subscription OAuth, or an OpenAI-compatible local endpoint). It runs on
  the user's hardware — their CI runner, a container, a box in the closet.

**What leaves the client's infrastructure is the client's choice.** The engine layer
never calls an LLM. The runner sends the prompts, tool results, and source excerpts
it selects to whichever provider endpoint the client configured: a hosted provider
(Anthropic, OpenAI) receives that material under the client's own account and terms,
while a local OpenAI-compatible endpoint keeps it on the client's network. Leveret
operates no service that receives that provider traffic, the reviewed checkout, or
the provider credentials. "Perimeter" below means that Leveret-side boundary, not
that provider calls never leave the client's network and not that no GitHub webhook
content ever transits a relay (see mode 2).

Deployment modes, same code:

1. **Fully self-hosted** (default, the privacy pitch): the user deploys both halves
   from this repo — App via GitHub's app-manifest one-click flow, runner wherever
   they like. No relay is involved: GitHub delivers webhooks directly to the user's
   App. The runner sends selected review inputs for model analysis to the provider
   endpoint the client chose; the reviewed checkout and credential storage remain
   client-owned. The App also publishes findings and walkthroughs to GitHub, which
   can include cited source excerpts. A local model does not make published reviews
   or GitHub API traffic stay inside the client's network.
2. **Optional relay (webhook plumbing, never hosted analysis)**: a shared App proxy
   verifies GitHub, reads a client-encrypted endpoint from trusted default-branch
   configuration, mints a repository-scoped installation token, and signs the raw
   delivery to the user's box. The box verifies the proxy key and its own `serves:`
   allowlist before it reviews or posts directly with that token. The relay handles
   the webhook delivery itself — event metadata and whatever PR text GitHub puts in
   the payload (titles, bodies, branch names) — plus the transient destination, and
   it mints a scoped installation token, so trusting a relay means trusting its
   operator with those. Reviewed-checkout analysis and provider credentials are not
   routed through it, and it performs no analysis. Clients who do not want a shared
   relay use mode 1. This relay is implemented optional delivery plumbing, not a
   hosted-analysis service or a product-service priority.

Either way the MCP surface stays the local/interactive interface; the App is a
second consumer of the same engine + agent-contract code, not a fork of it.

### Local mode (owner decision, 2026-12-14)

Some AI plans cannot back an organization-wide reviewer: a Claude Team seat is
personal, and its subscription cannot be shared. **Local mode** serves those users
without an App. One long-running server on the user's computer reads named
repositories as one GitHub account, which is the user's own or a second account kept
for Leveret, and acts as their review companion.

- **Work arrives by polling, not webhooks.** Each poll reads the open pull requests
  and the comments since the last read, and turns them into the same jobs a webhook
  would deliver. Those are a push (`trigger: auto`), a review requested from the
  account (`trigger: requested`), an `@<login> review` comment, and replies in finding
  threads. The jobs go through the same journal, settling, pause and review path as
  the App's. The first read of a repository records the pull requests already open
  and does not review them.
- **Seat protection.** Review commands count only from `commandsFrom`, which defaults
  to the account itself. This keeps colleagues from spending a personal subscription.
- **Publication is a toggle.** `comment` (default) publishes exactly as the App does.
  `draft` leaves the review pending for the account to edit and submit, and posts
  nothing else.
- **Identity by marker.** On a person's account, Leveret's posts and the person's
  share one login. Every body Leveret posts there starts with
  `<!-- leveret:own -->`. Incremental review, the learn feed and the discussion reader
  take only the account's marked posts as Leveret's, and the account's unmarked
  replies as the person's. App logins (`[bot]`) keep the login-and-type rule.
- **Local agents** reach a Streamable HTTP MCP endpoint on the loopback address. It
  has two tools: one queues a review and one reads the reviews' status.

Guide: [docs/local.md](docs/local.md).

### Branding a user-owned App (2026-08-22)

Self-hosting and branding pull against each other, and GitHub decides how far the
brand can travel: an App has exactly one webhook URL, so one shared "Leveret" App
cannot deliver to everybody's private server — mode 1 requires an App per user.
Two more constraints follow from GitHub's own rules: App names are unique across
all of GitHub (34 characters, slugged to lowercase with spaces as dashes), and the
App-manifest schema has no avatar field.

So the brand rides on three surfaces instead of on owning the name:

- **The name's leading word.** Setup names the App `Leveret <owner>`, which slugs to
  `leveret-<owner>` and signs every review `leveret-<owner>[bot]`.
- **The avatar**, uploaded by hand — the one manual step, called out on both setup
  pages with the PNG offered for download, because it is the mark that shows up
  beside every comment.
- **The comments themselves**, which are ours entirely: the walkthrough heading, the
  hare, and the acknowledgement copy carry the product regardless of the App's name.

Mode 2 would restore a single branded App, at the cost of a shared webhook relay
sitting between GitHub and the user's box — which is the trade that mode 2 already
is. It adds no hosted analysis: the relay sees webhook payloads and mints a scoped
token, but reviewed-checkout analysis and provider credentials are not routed
through it.

### Runner standardization (owner decision, updated 2026-12-03)

Prompt contracts alone do not standardize a reviewer: the harness (tool
orchestration, system framing, output discipline) shapes the review as much as the
model. **The harness is part of the reviewer.** The standardized client is `leveret-runner`, which drives the vendors'
own agent harnesses instead of a general-purpose one: Claude Code (`claude -p
--output-format stream-json`), Codex (`codex exec --json`), Grok Build
(`grok -p --output-format stream-json`) and Antigravity (`agy acp`, ACP). The lens experiments in
`docs/research/review-lenses/` all ran in official harnesses, and that is the setup
Leveret ships. The harness owns the model call, the agent loop and its native read,
search and shell tools; Leveret owns the phase instructions, its own tools, the
deadlines, the metrics and the output contract. The earlier Pi-based runner is
removed, with its loading of host skills, prompt templates and OMP extensions.

`--harness claude|codex|grok|antigravity` picks the harness (Codex by default). Model
routing (`leveret.model-routing/v3`) gives each discovery leg and the verifier a pool: a
strategy (`failover`, `round-robin`, `load-balance`, `reset-aware` or
`vendor-fallback-reset-aware`) and members, each a harness, model,
effort and optional account, so one review can mix harnesses. A v2 file, whose entries may
be single routes, is refused with the v3 shape to rewrite it in. The caller chooses harness,
model, effort and per-phase deadline; no raw harness passthrough exists. The effort is
held to the host's cap, then mapped to the nearest level the harness takes, never above
the requested one unless the harness takes nothing that low: Codex takes `off` (sent as its
`none`) through `xhigh`, Claude Code `low` through `max`, Grok Build and Antigravity `low`
through `xhigh`.

**Instructions.** Every harness keeps its own system prompt: Claude Code runs with its
default one, Codex gets neither `developer_instructions` nor a model
instructions file, and Antigravity gets no system-prompt append. Leveret's
instructions come in two parts. Short standing instructions, identical for every
phase, sit where the harness reads instruction files natively: `work/AGENTS.md` for
Codex, and the per-run `CLAUDE_CONFIG_DIR/CLAUDE.md` for Claude Code, loaded through
the `user` setting source only (the `project` source would also load nested
`CLAUDE.md` files from the checkout). Grok Build and Antigravity load no such file
under Leveret's isolation settings, so the standing text opens each of their turn
prompts instead. The phase's own instructions (the runtime's rules, its active
Leveret tools and, for a discovery leg or the verifier, its role) open the turn
prompt, ahead of the phase input.

**Results.** Each phase exposes a typed terminal `leveret_submit_phase` tool. Leveret
validates its arguments against the phase schema and performs dynamic ledger checks
before accepting the result; a rejected submission returns the validation error to
the model, which may correct it. The first accepted submission is the phase result:
the runner consumes the accepted arguments directly, never parses assistant text as
JSON, and ends the turn itself (Codex has no end-turn-on-tool option) after a short
grace period that lets the harness end on its own and report its token usage. When
Claude Code or Codex ends its turn without a submission, a native
`Stop` hook (passed with `--settings`, or in Codex's own `hooks.json`, trusted by a precomputed
`[hooks.state]` entry in the per-run user `config.toml`) blocks the stop once and reminds it in the same turn; the hook reads a flag
file that the runner writes on the read-only MCP mount when it accepts a submission, so
the contained harness cannot forge it. `grok -p` runs a `Stop` hook but ignores its reply, so a
Grok turn that completes without that flag is resumed instead (`--resume` of the turn's own
`--session-id`), once, with the reminder as its prompt. A phase that still ends without a submission is
retried once, as is one the provider's cybersecurity filter blocked (after one resume, for most lenses) when its pool has no other provider available; one that exceeds its deadline or is aborted is not. A turn aborted at its deadline gets a bounded grace to report its
terminal event, so a timed-out phase keeps its token usage.

**Tools over MCP.** Leveret's tools (diff, context, memory, the read-only Serena proxy,
the contained read/grep/find/ls tools, and the submission tool) are served by one MCP server per phase inside the
runner process, over streamable HTTP on a Unix socket in the run directory, behind a
per-phase bearer token. The harness starts `leveret-mcp-stdio` inside its sandbox as a
stdio MCP server that forwards to that socket, so no network path to the host is
needed. The Serena proxy runs in the runner, outside the harness sandbox, talking over
stdio to Serena in its own no-network container. Every call's evidence id is the
runner's own. No tool runs the checkout's code. Native harness tools return no
evidence id; the instructions tell the reviewer to read code it cites through
`leveret_read`.

**Run layout.** Each harness gets its own run directory, reused by every phase of
that harness in the review:

```
<run>/home/             per-run HOME (container: /home/leveret; writable)
  .claude/ | .codex/ | .grok/ | .gemini/   that harness's settings and a copy of its login only
    CLAUDE.md           standing instructions (Claude Code only)
    config.toml         Leveret's MCP server (Grok Build only, which takes none by flag)
<run>/work/             harness working directory (container: /home/leveret/work, read-only)
  AGENTS.md             standing instructions (Codex only)
  project/              the checkout under review, read-only, never copied
  docs/<name>/          operator documentation mounts (--docs name=path), read-only
<run>/mcp/p<n>.sock     a phase attempt's MCP socket, mode 0600 (container: /run/leveret, read-only directory)
```

Every harness's home is writable, so it can keep its transcripts and state; the home
is fresh for each review, and the CLI itself is mounted read-only. A review's phases
share the home, so the instruction files each harness loads from it
(`HARNESS_HOME_INSTRUCTIONS`: `~/.claude/CLAUDE.md` and `rules/`, `~/.codex/AGENTS.md`,
`AGENTS.override.md`, `hooks.json` and `config.toml`, `~/.grok/AGENTS.md` and `rules/`, Antigravity's
`~/.gemini/GEMINI.md`, `AGENTS.md` and `config/GEMINI.md`) are mounted read-only from
Leveret's copies: its standing instructions for Claude Code's `CLAUDE.md`, empty
otherwise; Codex's `hooks.json` and `config.toml` hold Leveret's Stop hook and its trust entry. No
phase can leave instructions there for the next, nor a hook or a hook trust of its own.

All four harnesses discover instruction files from their working directory upward,
so the checkout's own `AGENTS.md`, `.claude/`, `.agents/`, `.cursor/` and the like
stay material under `project/` instead of loading. `HOME` and the harness's home
variables point at the per-run home, so host settings, skills, hooks, plugins and
memory never load, and the harness process receives only an environment allowlist
(`PATH`, `LANG`, `TZ` and its own login variables): on CI, `GITHUB_TOKEN` and other
secrets stay out of the session. Autonomous reviews still materialize `.leveret.yml`
and repo rulings from the trusted base commit outside the checkout; PR-head policy
cannot disable review or suppress its own findings.

For Claude Code and Codex this is tested end to end against a mock provider inside
their containers (`test/harness-isolation.integration.test.ts`): a checkout carrying
`AGENTS.md`, `CLAUDE.md` (nested too), `.claude/` settings, hooks and skills,
`.mcp.json`, `.codex/config.toml`, `.agents/skills` and `.cursor/hooks.json` puts none
of them in a request and runs no hook, while Leveret's standing instructions arrive.
For Grok Build and Antigravity the same test is open: their isolation rests on the
flags and environment above, not yet on a run against a hostile checkout.

**Sandbox.** Each harness runs in a container of its own (Docker or
Podman, `--container-runtime`, detected when not given; rootless Podman is preferred),
from one image built by `npm run container:build` that contains no harness CLI. Only
Codex's license allows redistributing its CLI, so no image carries one: `leveret-harness
install` runs each vendor's official installer (latest version) in a container whose
home is a per-harness volume and which mounts nothing else, so vendor code never reaches the CLI store; an
offline container then copies the CLI's own files (binaries and unpacked runtime, an allowlist per harness; never
settings, logins or caches), once per version, into a folder of the `leveret-harness-cli` volume. Updates run the
CLI's own update command in that volume, on demand or hourly or daily (`LEVERET_<HARNESS>_AUTOUPDATE`). A review
picks each harness's latest version at its start, and every container mounts that folder's paths read-only into the
per-run home as volume subpaths, so no review copies a CLI, all its containers run one version, no two reviews
share a home, and the harness cannot change its CLI or add a command to `PATH`. Every harness container, update
containers included, has the hostname `leveret` and the store keeps nanosecond mtimes: Grok reuses its unpacked
runtime only when both match. The image tag and each version's name and the SHA-256 of its files are part of the
reviewer identity. A review starts each harness's
container on first use, reuses it across that harness's phases and legs, and removes
it at the end or on abort. The container runs with every capability dropped, a
read-only root, and only the run directory, the checkout, the docs mounts,
Leveret's package (`dist/`, `node_modules/` and `package.json`, read-only) and, when
it exists, the `leveret-tools` volume (read-only) mounted. The volume's toolchains
(Python 3.13 with uv, Go, Rust, JDK 21, .NET, Deno, Lean) are on the harness's `PATH`
with their environment, for analysis that runs none of the checkout's code, such
as `go vet`. The standing instructions name the toolchains found and forbid
running the project's tests, builds or scripts: checkout code would run beside the
harness's credentials, so tests are to run in a credential-free container of their
own (#155). What agents write goes to the writable home or an executable `/tmp`; the
toolchains found are recorded in the sandbox identity. A missing volume or toolchain
only leaves it out. The
harness runs as the host user, mapped to the same uid under rootless Podman; as `0:0`
under rootless Docker, where container root is the host user; and as the fixed
non-root uid 10001 when Leveret runs as root, which the run's home, `work/` and socket
directory are handed to (the checkout and docs must then be readable by others). Its network
reaches the open internet (lenses look things up online) but not local networks:
before the harness starts, a short-lived helper with `NET_ADMIN` joins the
container's network namespace and blocks RFC 1918 ranges, `100.64.0.0/10`,
link-local (cloud metadata), the host, multicast and the IPv6 equivalents; the harness
container itself never holds a capability that could undo the rules. Web access is
set per agent (spec section 5a, #105): `--web` / `--web-agent` (or `LEVERET_WEB` /
`LEVERET_WEB_AGENTS`), narrowed but never widened by the trusted base
`.leveret.yml`. An agent without it runs in a container of its own (the pool keys
containers by harness and policy; in `lenses/v1` by lens, each lens's container
started only once its session holds an account slot and removed when its lens is
done, so the account limit bounds the lens containers at work; one whose lens waits
out a rate limit stays, idle, without a slot; no container gets the container runtime's socket), where the network lock lets out only the uid of
an egress proxy sidecar that tunnels to the harness's provider hosts alone, and the
harness's web tools are off ([docs/runner.md](docs/runner.md#web-access)). Without a
container runtime the runner refuses to start; host execution (`--sandbox=none`) is
not supported. Bubblewrap is not used.

**Logins.** API keys pass through the environment allowlist (`ANTHROPIC_API_KEY` or
`CLAUDE_CODE_OAUTH_TOKEN`, `CODEX_API_KEY`, `XAI_API_KEY`, `GEMINI_API_KEY`).
Subscription logins are files: Codex `$CODEX_HOME/auth.json`, Grok
`~/.grok/auth.json`, and the Antigravity profile's `acp_token.json`, each overridable
with `LEVERET_CODEX_AUTH`, `LEVERET_GROK_AUTH` and `LEVERET_ANTIGRAVITY_AUTH`, and
skipped when any of the harness's login variables is set. The harness gets a private
copy (mode 0600) in its per-run home, never the host file, which a shell in the
container could otherwise overwrite. Harnesses rotate their tokens in place, so after
the review a changed copy is written back to the host file only when it still parses
and names the same account (Codex: `tokens.account_id`, matching the id_token's
claim). Grok's and Antigravity's login files name no account Leveret can check, so
their copies are never written back and a rotation there may log the host out; the
runner says so on stderr. Subscription use is at the user's own risk.

**Accepted risks.** With web access open, a prompt-injected reviewer could send code
it can read to an outside address; for public repositories this exposes nothing new,
for private ones it is the operator's choice. The harness's own login (an API key in
its environment, or its login file) is inside the container and readable by the
harness, so a prompt-injected reviewer could send it out as well. An auth proxy on
the host that adds credentials outside the container was considered and deferred,
since such proxies risk the vendor accounts being banned; use limited or throwaway
keys where possible. Claude Code's login directory is additionally denied to its
`Read` tool. Web access can be turned off per agent, which leaves only the provider
hosts reachable, so a reviewer can then send what it reads only to its own provider
account.

Serena runs in a per-review container with no network, reading a disposable
symlink tree of the checkout and the read-only `leveret-tools` volume, and writes
configuration/cache only under its own `/tmp`. Leveret creates a fresh
`SERENA_HOME`, launches the symlink tree as the active project, and successfully queries one representative
source file for every detected packaged language before exposing any model phase; a language whose query fails
is recorded as skipped and the rest stay available.
Runtime LSP downloads are refused. Its dashboard, HTTP server, GUI, tray manager,
and anonymous usage reporting are disabled. The runner records durable index
identity, warmup seeds, and tool metrics.

The volume holds every server of the pinned Serena release (2.1.0) that installs
and passes an offline index of its fixture, with the toolchains Leveret installs
(Go, Rust, JDK, .NET, Deno, Lean). Each server is named with its version and license
before download, and servers Leveret may not redistribute are downloaded onto the
operator's host under the operator's rights. Servers whose toolchain is missing are
reported unavailable with the reason rather than falsely labeled staged.

The autonomous runner can read trusted rulings but cannot promote its own
verdicts into memory. Its verdicts remain in the durable run artifact; versioned
repo memory and the authenticated human learn feed remain the write paths. This
prevents review-target prompt injection from teaching future reviews.

Every review's run configuration, kept on the host, records the harness, model, effort, sandbox level and images,
docs mounts, the phase instructions' hashes, live capabilities, per-phase Leveret
tool metrics, the harness's own tool calls per phase, and token usage per phase
attempt (input, cached input, cache write, output, reasoning). `LEVERET_RUNNER`
remains the bring-your-own-harness escape hatch.

The interactive MCP path is deliberately not standardized: a human is present there
to judge their own client and tool configuration. Autonomous App/Actions reviews use
`leveret-runner` so comparable reviews have one known instruction and tool surface
per harness.

## Agent pipeline

```
[diff] → evidence pack + guidance rules ──┐
         LSP blast radius ────────────────┼→ [review agent] → concerns
         LSP diagnostics on touched files ┘        ↓
                                        [verification agent]
                                 refute-or-evidence, 3-grade verdicts
                                          ↓                ↓
                                   actionable → report   priced-noise / false-positive
                                                          → remember → dropped
```

- **Review agent** (read-only): input is the diff, graded leads, and structural
  context. It must trace changed symbols through the language servers to call sites outside
  the diff — cross-file breakage is the class a diff-only reviewer structurally
  misses. Output: concerns with location and claimed impact.
- **Verification agent** (read-only, adversarial): tries to refute every concern and
  every surviving lead. Evidence bar: cited current code, never
  plausibility. Unverifiable → dropped silently. This asymmetry — generation is
  generous, publication is strict — is what keeps the output trustworthy.

Both are prompt contracts (files in `agents/`), executable by any client that can
spawn read-only subagents; leveret ships the contracts, not an orchestrator.

## Providers (BYOM — explicit requirement, 2026-08-20)

The engine layer stays model-free. Everywhere leveret drives or configures a model
(P5 harness, any future direct integration), BOTH providers are first-class, each
through BOTH auth paths:

- **Anthropic Claude** — API key, and OAuth for Claude Pro/Max subscriptions.
- **OpenAI** — API key, and OAuth for ChatGPT subscriptions.
- **Local models** — llama.cpp (`llama-server`), Ollama, vLLM, LM Studio and kin, which
  all speak the OpenAI-compatible API. This falls out of the OpenAI path done right:
  the base URL is configurable and the API key optional — a hardcoded
  `api.openai.com` or a mandatory key would silently exclude every local backend.
  Fully-offline review (the self-hosted pitch) depends on this path.

Practical consequence for P5: the agent contracts must run unmodified under a client
authenticated either way (e.g. Claude Code under a Max subscription or an API key;
a Codex/ChatGPT-backed client likewise), and any provider abstraction leveret ships
treats subscription OAuth as a peer of the API key, never an afterthought.

## Roadmap

- [x] **P1** — engine registry (semgrep, gitleaks, shellcheck, ruff, actionlint),
      normalized findings, MCP `scan` + `ast_search`, integration tests
- [x] **P2** — profiles (landed)
      suppressions, suppression reporting
- [x] **P3** — memory store, fingerprints + anchors, `remember` + `memory` tools,
      auto-apply in `scan`, promotion candidates
- [x] **P4** — engine additions: osv-scanner (dependency CVEs), zizmor (workflow
      security), project-local phpstan/phpcs, custom ast-grep rule packs
- [x] **P5** — review + verification agent prompt contracts
- [ ] **P6** — benchmark, then the adoption decision
- [x] **2026-12-14** — P1, P2's suppressions, P3's auto-apply and P4 removed with the
      engines (see "Static analysis and execution removed")

### Current priorities and deployment reality (owner decision, 2026-10-02)

**Deployment reality.** Leveret runs on the client's infrastructure with the client's
provider account (see "Distribution"). There is no Leveret-hosted analysis service,
so hosted-service cost, quota, and fairness limits are not product requirements.
Model spend, runtime, and resource ceilings belong to the client; clients may opt
into resource limits, and Leveret does not impose speculative ones.

**Priority order for further work** — every roadmap item is judged against these, in
this order:

1. **Working end-to-end reviews** on real PRs: trusted-base policy, runner,
   verification, and publication completing without operator repair.
2. **Report quality**: actionable, accurate findings with importance tiers and a
   walkthrough that shows what was checked.
3. **Consequential defect recall and precision**, measured on the frozen corpus and
   independently adjudicated; not finding count.
4. **Independent verification and beyond-diff evidence**: each published claim
   survives an adversarial refute-or-evidence pass, and out-of-diff consumers and
   contracts are traced with checked evidence rather than text guesses.
5. **Honest coverage**: unavailable, skipped, unresolved, overflowed, and failed
   scope stay distinct from "examined and clean" (`null`/`unknown`, never zero).

**Secondary** unless a concrete measured quality or reliability blocker exists:
cache reuse, concurrency, model routing, prompt/context compression, and latency
tuning. Model choice follows measured review quality; a cheaper model is not
promoted to protect service economics Leveret does not have. The frozen warm-cache
median gate below is retained as written; it does not make speed the next goal.

**File eligibility.** The owner policy is *no arbitrary file-count limits by
default*: a review examines the files the change and its evidence require, and
anything it cannot examine is reported as unexamined rather than silently trimmed.
The Java bridge's 2,000-file rejection went away with the bridge (2026-12-14). Any
unexamined coverage or failed review must be explicit.

**Bounded mechanics are not eligibility caps.** Tool-output transport bounds,
per-phase context budgets, the bounded post-walk lead stream (overflow IDs and bytes
recorded), and the guidance-card packet budget control evidence delivery and
attention; they are not a rule excluding repositories by file count. Deadlines and
cancellation bound execution. These limits can leave work incomplete, so retrieval
must expose omissions and the report must retain unresolved or unexamined scope.

The current evidence pack also has `MAX_SELECTED_FILES=200` and
`MAX_WORKFLOW_FILES=20` detail caps, with omission counts and at most 100 omitted
IDs (`MAX_OMITTED_IDS`). These are current implementation limits, not endorsed
repository eligibility policy or proof of exhaustive coverage. Quality work must
test whether pagination/targeted retrieval retains decisive evidence and preserves
honest unexamined scope; do not justify these limits using hosted-service costs.

**Unchanged requirements.** Checkout and PR-derived content stay untrusted;
isolation, credential handling, trusted-base policy, provenance, bounded transport,
cancellation, and honest incomplete coverage remain required. The frozen bench and
parity thresholds are not weakened by this reprioritization.

**Shipped implementation versus next quality proof.**

- Shipped (implemented on `main`): the standardized runner (on the official harnesses
  since leveret-dev/leveret#105, Pi before) and fixed index/tool
  adapters, the accounted post-walk lead stream, private audit traces, replay /
  report / parity tooling. (Java reference evidence through Inspect shipped in
  leveret-dev/leveret#78 and was removed on 2026-12-14.)
- Next quality work (P6): classify remaining discovery, evidence, verification and
  reporting failures from current traces; fix the highest-leverage cause and prove
  the resulting end-to-end review with controls. Add held-out and organic reviews
  separately from the frozen corpus. Resume the formal five-trial experiment when
  candidate quality/reliability is credible, independently adjudicate it, and read
  the `bench:parity` decision. Until that decision passes, no parity or
  CodeRabbit-retirement claim is made.

## Validation gate (the benchmark)

Corpus data lives in `bench/corpus.v1.json`: one strict, hashed row per root
CodeRabbit finding, with accepted/rejected disposition provenance,
`original_commit_id`, an exact frozen two-dot range, source range and mechanism,
scorer notes, and bounded typed defect-presence predicates. The two committed
`leveret.work-item/v1` snapshots are hash-pinned inputs; replay never fetches mutable
PR text. The corpus validates mechanically as 12 accepted targets plus the rejected
#2521 GNU-tar control. A repaired head or failed precondition is invalid, never a
miss.

`npm run bench:experiment-plan -- --corpus bench/corpus.v1.json --experiment
<experiment.json>` validates a strict `leveret.replay-experiment/v1` manifest and
prints the complete run plan without invoking a model. Every configuration pins
the corpus, context/discovery/scheduler/routing variables, prompt/tool/policy/card/
rule/cache hashes, reference hardware, one cold trial, and exactly four warm trial
IDs. Discovery and scheduling remain independent variables; routing is a
separately hash-pinned host file outside the checkout.

`npm run bench:replay -- <repo> --corpus bench/corpus.v1.json --experiment
<experiment.json> --routing <outside-checkout.json> --routing-sha256 <hash>` is the
paid boundary. It validates frozen commits and executable preconditions before
calling the standardized runner, persists complete and failed outcomes, and
rejects actual run identities that differ from the manifest. No command runs paid
trials automatically after landing.

Focused diagnostic replays may select one frozen range with `--range <range-id>`.
Historical repository rulings that postdate the frozen base may be supplied with
the paired `--trusted-memory <outside-checkout.jsonl>` and
`--trusted-memory-sha256 <hash>` options. The replay validates the file location
and hash, uses the same overlay for the evidence pack and the runner,
records its identity in the audit, and includes it in cache keys. Formal parity
decisions still require the experiment manifest and its five pinned trial IDs.

Finalized #51 runs feed `npm run bench:report -- --corpus
bench/corpus.v1.json --json <source.json> [--markdown <report.md>] <run-dir...>`.
JSON is the deterministic source; Markdown only renders it. Runs remain grouped by
the exact experiment configuration and retain generation, verification,
publication, validity, tool/schema failures, stage/wall/worker timings, cold/warm
cache metrics, tokens/cost when supplied, and extra-real/beyond-diff counts.
Missing detail stays `null`/`unknown`, never zero or clean. Semantic target states
come only from explicit adjudication, never titles.

The immutable thresholds live only in `bench/parity-gate.v1.json`.
The frozen 2026-08-25 valid reruns published six independently accepted findings:
one overlapped the 12-target set and five were extra-real; all six were in-diff.
The gate therefore freezes extra-real at five and beyond-diff at zero.
`npm run bench:parity -- --corpus bench/corpus.v1.json --report <source.json>
--adjudication <independent.json> --experiment <experiment.json> --json
<decision.json> [--markdown <decision.md>]` consumes those four JSON inputs and
emits one `pass | fail | blocked` decision with evidence per gate. It requires
4/5 generation and 3/5 publication for every accepted mechanism, at least 90%
independently adjudicated precision, at least 95% completed-run reliability, no
frozen-baseline extra-real or beyond-diff regression, no priced-noise or rejected
GNU-tar publication, and a warm-cache median no greater than ten minutes on the
declared hardware. Cold time and summed worker compute are separate evidence.
Missing, mixed, invalid, or under-five data blocks. CodeRabbit retirement remains
blocked unless every candidate gate passes.

**Qualification (2026-10-02).** The thresholds above are frozen and unchanged,
including the warm-cache median bound; they are acceptance evidence, not a license
to trade review quality for speed. Historical trial results stay as recorded. New
optimization work is secondary to the quality priorities under "Roadmap" unless a
gate or measured reliability failure names it as the blocker.
