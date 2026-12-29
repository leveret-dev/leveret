<p align="center">
  <img src="assets/logo.svg" width="320" alt="Leveret logo">
</p>

<h1 align="center">Leveret</h1>

<p align="center">
  <em>A leveret is a young hare — small, fast, and born with its eyes open.</em>
</p>

<p align="center">
  <strong>Self-hosted, bring-your-own-AI code reviews that read the whole codebase and verify every finding before posting.</strong>
</p>

---

Leveret is an open-source, self-hosted alternative to hosted AI code-review bots. It runs
on your own machine or server, drives the AI agent harnesses you already use (**Claude Code**,
**Codex**, **Grok Build**, or **Antigravity** — via API keys or subscriptions), navigates
your repository with real language servers, and challenges every candidate finding in an
independent verification pass before anything reaches a pull request.

The engine layer never calls an LLM itself, and Leveret operates no hosted analysis
service: your repository checkouts and AI credentials stay on your own infrastructure.

> **Status:** Early public availability. Leveret is used daily on real repositories and
> ready to try, with active iteration on discovery modes and ergonomics.

## Why Leveret?

- **Bring your own AI (BYOAI).** Use Claude Code, Codex, Grok Build, or Antigravity with
  your existing API keys or subscriptions. Configure multi-account pools with `failover`,
  `round-robin`, `load-balance`, or quota `reset-aware` routing.
  *(Check your service provider's Terms and Conditions before using subscription logins or
  account pooling, as they may not be allowed by your provider. Using a dedicated account
  for Leveret **may** be fine, depending on the provider, even when pooling isn't.)*
- **Zero-knowledge official GitHub App proxy.** Don't want to register and maintain your
  own GitHub App? Install the official [`leveret-dev`](https://github.com/apps/leveret-dev)
  App and point it at your box through our zero-knowledge proxy (`proxy.leveret-dev.io`) —
  an architecture not currently offered by other review tools. Your endpoint URL is
  asymmetrically encrypted (`endpoint_jwe`) in `.leveret.yml` so it stays private from
  others even in public repositories, the proxy never clones your repository, fetches pull
  request diffs, or holds your AI keys, it pairs effortlessly with **Cloudflare Tunnels**
  and **Tailscale Funnel**, and the proxy itself is open source (AGPL-3.0) at
  [`leveret-dev/proxy`](https://github.com/leveret-dev/proxy).
- **Private by architecture.** Everything runs in locked-down containers on your own
  hardware. Prompts and source excerpts go only from your runner to the model provider you
  configure — never through Leveret-operated analysis servers.
- **Reads beyond the diff.** A read-only [Serena](docs/runner.md#installing-serena-and-language-servers)
  language-server container lets reviewers trace definitions, references, and blast radius
  across the entire checkout.
- **Adversarial verification, not noise.** Discovery finds concerns across correctness,
  hostile inputs, contracts, test honesty, and blast radius; a verification step then
  tries to refute every claim. Unverified claims are dropped. Survivors publish in clear
  tiers (`critical`, `major`, `minor`, `nit`) with optional syntax-checked fix
  suggestions.
- **Learns from your team.** Maintainer replies on PR findings automatically turn into
  standing repository rules (alongside `.leveret/memory.jsonl` and the operator dashboard),
  building codebase-specific case law that both suppresses noise and catches rule
  violations.
- **Built for real workflows.** Incremental re-reviews on new pushes, `@<app> review` and
  `full review` commands, active-development pause, an operator dashboard with live
  transcripts and token/cost/quota tracking, and private audit traces.

## See it in action

**Tiered inline review with committable fix suggestion and lens attribution:**

<p align="center">
  <img src="assets/pr-review.png" width="880" alt="Leveret PR review walkthrough and inline Major finding with committable suggestion">
</p>

**Operator dashboard with live pipeline stages, container transcripts, and token/cost/quota tracking:**

<p align="center">
  <img src="assets/dashboard-review.png" width="880" alt="Leveret operator dashboard showing review pipeline, containers, and usage">
</p>

## Choose how to run it

| Mode | Best for | Setup | Guide |
| --- | --- | --- | --- |
| **Official GitHub App (proxy mode)** | Easiest autonomous reviews without creating your own GitHub App | Install [`leveret-dev`](https://github.com/apps/leveret-dev) + commit `.leveret.yml` + HTTPS endpoint (reverse proxy or Cloudflare/Tailscale tunnel); reviews run on your box | [docs/app.md#official-github-app-zero-knowledge-proxy](docs/app.md#official-github-app-zero-knowledge-proxy) |
| **GitHub App (self-hosted)** | Teams & organizations wanting full control with zero relay | Register your own GitHub App via `/setup` + HTTPS endpoint (reverse proxy or tunnel) | [docs/app.md#create-your-own-github-app-self-hosted](docs/app.md#create-your-own-github-app-self-hosted) |
| **Local mode** | Solo developers or personal AI subscriptions | Polls named GitHub repos as one account — no App, webhook, or public URL; includes a local MCP endpoint | [docs/local.md](docs/local.md) |
| **Interactive (MCP)** | On-demand local reviews inside your own agent client | Register the stdio MCP server in Claude Code or any MCP client (no containers required) | [docs/interactive.md](docs/interactive.md) |

## How each operation mode works

Across every mode, **your repository code, language servers, and AI credentials stay on
your own machine**. What changes is how review triggers arrive and how findings are
published.

### Autonomous GitHub modes

#### 1. Official GitHub App (zero-knowledge proxy mode)

Install the official [`leveret-dev`](https://github.com/apps/leveret-dev) App and commit
your asymmetrically encrypted endpoint (`endpoint_jwe`) in `.leveret.yml` — keeping your
box's URL private from anyone else reading the repository, even on public repos. When a
PR event arrives, `proxy.leveret-dev.io` (open source under AGPL-3.0 at
[`leveret-dev/proxy`](https://github.com/leveret-dev/proxy)) forwards only a signed
webhook delivery and a short-lived, repository-scoped installation token to your box,
pairing effortlessly with **Cloudflare Tunnels** and **Tailscale Funnel**. Your server
verifies the Ed25519 signature and `LEVERET_SERVES` allowlist, clones and reviews locally,
and posts directly to GitHub as `leveret-dev[bot]`. The proxy never clones your
repository, fetches pull request diffs, or holds your AI keys — webhook events only pass
through in memory. Guide:
[docs/app.md#official-github-app-zero-knowledge-proxy](docs/app.md#official-github-app-zero-knowledge-proxy).

```mermaid
flowchart LR
    GH["📄 GitHub PR /<br>comment / reply"]:::gh
    RELAY["🔀 Official leveret-dev App +<br>proxy.leveret-dev.io<br>(no repo clones · no AI keys)"]:::tun
    TUN["🌐 HTTPS endpoint<br>(reverse proxy / Cloudflare / Tailscale)"]:::tun
    subgraph box["🏠 Your machine"]
        direction TB
        APP["⚙️ leveret-app<br>verifies signature +<br>LEVERET_SERVES"]:::core
        RUN["📦 Isolated containers<br>Serena LSP + AI harness"]:::agent
        APP --> RUN
    end
    LLM["🧠 Your AI provider"]:::store
    GH -- "webhook" --> RELAY
    RELAY -- "signed delivery +<br>scoped token" --> TUN --> APP
    RUN -- "prompts + excerpts" --> LLM
    APP -. "clone & post as<br>leveret-dev[bot]" .-> GH

    classDef gh fill:#6ea8fe,stroke:#3d6fd9,color:#111
    classDef tun fill:#ffc86b,stroke:#cc8f22,color:#111
    classDef core fill:#7ed6a2,stroke:#3d9e6a,color:#111
    classDef agent fill:#c9a0f5,stroke:#9059d1,color:#111
    classDef store fill:#9fd8e3,stroke:#4d9aab,color:#111
```

#### 2. Self-hosted (your own GitHub App)

Register your own GitHub App via Leveret's `/setup` page and expose port `8090` over
HTTPS (via a reverse proxy, Tailscale Funnel, Cloudflare Tunnel, or smee). GitHub delivers
webhooks directly to your server, which holds your App's private key and webhook secret
locally — no proxy or relay is involved at all. Reviews publish under your own bot name
(for example `leveret-acme[bot]`). Guide:
[docs/app.md#create-your-own-github-app-self-hosted](docs/app.md#create-your-own-github-app-self-hosted).

```mermaid
flowchart LR
    GH["📄 GitHub PR /<br>comment / reply"]:::gh
    TUN["🌐 HTTPS endpoint<br>(reverse proxy / tunnel)"]:::tun
    subgraph box["🏠 Your machine"]
        direction TB
        APP["⚙️ leveret-app<br>holds your App key &amp;<br>webhook secret"]:::core
        RUN["📦 Isolated containers<br>Serena LSP + AI harness"]:::agent
        APP --> RUN
    end
    LLM["🧠 Your AI provider"]:::store
    GH -- "webhook" --> TUN --> APP
    RUN -- "prompts + excerpts" --> LLM
    APP -. "clone & post as<br>leveret-you[bot]" .-> GH

    classDef gh fill:#6ea8fe,stroke:#3d6fd9,color:#111
    classDef tun fill:#ffc86b,stroke:#cc8f22,color:#111
    classDef core fill:#7ed6a2,stroke:#3d9e6a,color:#111
    classDef agent fill:#c9a0f5,stroke:#9059d1,color:#111
    classDef store fill:#9fd8e3,stroke:#4d9aab,color:#111
```

### Local-first modes

#### 3. Local mode (no App, no tunnel)

Run `leveret-app` on your own computer with a `local:` section in `config.yml`. Instead
of receiving webhooks, it polls the GitHub repositories you list using one GitHub account
(yours or a dedicated machine user) and also serves a loopback MCP endpoint
(`http://127.0.0.1:8090/mcp`) so local coding agents can request reviews on demand.
Reviews publish either as normal comments or as pending drafts for you to edit before
submitting. Guide: [docs/local.md](docs/local.md).

```mermaid
flowchart LR
    GH["📄 Named GitHub repos<br>(pushes, requests,<br>@login review)"]:::gh
    AGENT["💻 Local agent<br>(optional HTTP MCP)"]:::tun
    subgraph box["🏠 Your machine"]
        direction TB
        APP["⚙️ leveret-app (local)<br>polls API + 127.0.0.1/mcp"]:::core
        RUN["📦 Isolated containers<br>Serena LSP + AI harness"]:::agent
        APP --> RUN
    end
    LLM["🧠 Your AI provider"]:::store
    GH -- "API poll" --> APP
    AGENT -- "review_pull_request" --> APP
    RUN -- "prompts + excerpts" --> LLM
    APP -. "comments or<br>pending draft" .-> GH

    classDef gh fill:#6ea8fe,stroke:#3d6fd9,color:#111
    classDef tun fill:#ffc86b,stroke:#cc8f22,color:#111
    classDef core fill:#7ed6a2,stroke:#3d9e6a,color:#111
    classDef agent fill:#c9a0f5,stroke:#9059d1,color:#111
    classDef store fill:#9fd8e3,stroke:#4d9aab,color:#111
```

#### 4. Interactive (MCP, no containers)

Register Leveret's stdio MCP server directly inside Claude Code or any MCP-capable agent
client. No Docker, containers, or Serena install is needed: your client supplies the
model and tools while Leveret serves the `review` and `verify` contracts (with your
repo's accumulated rulings injected), git-churn `context`, and `remember` / `memory` /
`learn` tools backed by `.leveret/memory.jsonl`. Guide:
[docs/interactive.md](docs/interactive.md).

```mermaid
flowchart LR
    CLIENT["💻 Your agent client<br>(Claude Code, etc.)"]:::agent
    MCP["🔌 leveret MCP server<br>prompts + context + memory"]:::core
    REPO["📁 Local checkout<br>+ .leveret/memory.jsonl"]:::store
    CLIENT <-- "stdio MCP" --> MCP
    MCP <-- "git history + rulings" --> REPO

    classDef core fill:#7ed6a2,stroke:#3d9e6a,color:#111
    classDef agent fill:#c9a0f5,stroke:#9059d1,color:#111
    classDef store fill:#9fd8e3,stroke:#4d9aab,color:#111
```

## Quick start

**Prerequisites:** Node 22.19+, `git`, `rg` (ripgrep), Docker (26+) or Podman, and a login
or API key for Claude Code, Codex, Grok Build, or Antigravity.

```sh
git clone https://github.com/leveret-dev/leveret && cd leveret
npm install && npm run build
npm run container:build
npx leveret-harness install            # installs Claude Code, Codex, Grok Build, Antigravity CLIs
npx leveret-serena install             # installs Serena + language servers (read-only volume)
```

Then pick your mode:

- **Official GitHub App (proxy mode):** Expose port `8090` over HTTPS (reverse proxy,
  Tailscale Funnel, or Cloudflare Tunnel), install
  [`leveret-dev`](https://github.com/apps/leveret-dev), commit `.leveret.yml` from
  `https://proxy.leveret-dev.io/setup`, and start the server.
  See [docs/app.md#official-github-app-zero-knowledge-proxy](docs/app.md#official-github-app-zero-knowledge-proxy).
- **Local mode (no App or tunnel):** Configure `runner.command` and `local:` in
  `~/.leveret-app/config.yml` and run `node dist/app/server.js`.
  See [docs/local.md](docs/local.md).
- **Self-hosted GitHub App:** Expose port `8090`, start the server, and visit `/setup`.
  See [docs/app.md#create-your-own-github-app-self-hosted](docs/app.md#create-your-own-github-app-self-hosted).
- **Interactive MCP (no containers needed):**

  ```sh
  claude mcp add leveret -- node "$PWD/dist/server.js"
  ```

  See [docs/interactive.md](docs/interactive.md).

## How a review works

```mermaid
flowchart TD
    D[/"📄 PR diff"/]:::gh
    S["🔍 Host facts<br>evidence pack + guidance rules"]:::core
    R["🐇 Discovery<br>lenses + cross-file blast radius"]:::agent
    V["⚖️ Verification<br>refute or ground in cited code"]:::agent
    T[/"📋 Tiered inline comments<br>+ walkthrough summary"/]:::gh
    D --> S
    D --> R -- concerns --> V -- survivors only --> T
    S -- bounded post-walk leads --> V
    classDef gh fill:#6ea8fe,stroke:#3d6fd9,color:#111
    classDef core fill:#7ed6a2,stroke:#3d9e6a,color:#111
    classDef agent fill:#c9a0f5,stroke:#9059d1,color:#111
```

1. **Deterministic host facts.** Leveret builds a bounded evidence pack from the diff
   (file dispositions, project/workflow facts, caveat cards, and guidance rules). It runs
   no static-analysis engines or vulnerability scanners — keep those in your CI.
2. **Discovery.** Agent harnesses inspect the change and trace changed symbols across the
   codebase via Serena LSP (single-phase by default, with opt-in `specialized/v1` and
   multi-lens `lenses/v1` pipelines).
3. **Adversarial verification.** Every concern and post-walk lead is challenged against
   the actual code. Claims that can neither be refuted nor grounded in cited code are
   dropped — never silently published.
4. **Tiered reporting.** Actionable in-diff findings (`critical` / `major` / `minor`)
   become inline comments with optional syntax-checked fix suggestions. Out-of-diff
   findings, pre-existing issues, test/docs findings, nits, and run details stay neatly
   collapsed in the walkthrough summary.
5. **Continuous learning.** Replies from maintainers on findings are distilled into
   repository rulings (stored in `.leveret/memory.jsonl` or host learnings and editable in
   the dashboard) so future reviews apply your team's conventions.

## Security & isolation

Leveret treats every reviewed checkout as **hostile input**:

- **Isolated containers:** Each harness runs in a fresh container with a read-only CLI
  mount and a per-run home. The reviewed repo's `AGENTS.md`, `CLAUDE.md`, hooks, skills,
  and settings are treated as material to review, never as instructions.
- **No repo code execution:** Neither Leveret nor the harness container runs project
  builds, tests, or scripts beside model credentials. Serena runs in its own no-network,
  read-only container.
- **Optional egress lockdown (`--web off`):** Restricts an agent container to its model
  provider's endpoints through an allowlist proxy with TLS SNI verification and disables
  harness web tools.
- **Private audit traces:** Every autonomous run writes a redacted, checksummed,
  owner-only audit trace under `LEVERET_DATA`; raw repository content never enters default
  stdout.

> **Note on credentials & terms:** A harness can read its own login inside its container;
> use scoped API keys where possible. Subscription logins are supported at your own risk.
> Check your service provider's Terms and Conditions before using subscription logins or
> multi-account pooling, as they may not be allowed by them. Using a dedicated account for
> it *may* be fine, depending on the provider, even when pooling isn't.

## Reference & documentation

Browse the full [documentation index](docs/README.md) or jump straight to a guide:

| Topic | Guide |
| --- | --- |
| **Deployment modes** | [Local mode](docs/local.md) · [GitHub App & zero-knowledge proxy](docs/app.md) · [Interactive MCP](docs/interactive.md) |
| **Repository config (`.leveret.yml`)** | [Repository configuration & PR commands](docs/repository-config.md) |
| **Server config (`config.yml`)** | [Server configuration & multi-account pools](docs/configuration.md) |
| **Runner & sandboxing** | [Harnesses, Serena toolbelt, `--web off` egress proxy & logins](docs/runner.md) |
| **Dashboard & metrics** | [Operator dashboard, HTTP API & Prometheus](docs/dashboard.md) |
| **Operations & audits** | [`$LEVERET_DATA` layout, blue/green deploys, cache & audit traces](docs/operations.md) |
| **Architecture & design** | [DESIGN.md](DESIGN.md) |

## Development

```sh
npm run build   # compile TypeScript
npm test        # run test suite
```

Once per clone, run `sh scripts/setup-hooks.sh` from the repository root to configure
Worktrunk.

## License

[AGPL-3.0-or-later](LICENSE). Third-party material: [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
