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
  an architecture not currently offered by other review tools. Your endpoint URL stays
  encrypted in `.leveret.yml`, the proxy never sees your code or AI keys, and it pairs
  effortlessly with **Cloudflare Tunnels** and **Tailscale Funnel**.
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
| **Local mode** | Solo developers or personal AI subscriptions | Polls named GitHub repos as one account — no App, webhook, or public URL; includes a local MCP endpoint | [docs/local.md](docs/local.md) |
| **GitHub App (self-hosted)** | Teams & organizations wanting full control | Register your own GitHub App via `/setup` + Tailscale/Cloudflare tunnel | [docs/app.md](docs/app.md) |
| **Shared App relay (proxy)** | Autonomous reviews without creating your own GitHub App | Install [`leveret-dev`](https://github.com/apps/leveret-dev) + commit `.leveret.yml`; reviews still run on your box | [docs/app.md#shared-leveret-app-relay](docs/app.md#shared-leveret-app-relay) |
| **Interactive (MCP)** | On-demand local reviews inside your own agent client | Register the MCP server in Claude Code or any MCP client | [docs/interactive.md](docs/interactive.md) |

## How each operation mode works

Across every mode, **your repository code, language servers, and AI credentials stay on
your own machine**. What changes is how review triggers arrive and how findings are
published.

### Autonomous GitHub modes: Self-hosted App vs. Zero-knowledge proxy

```mermaid
flowchart LR
    subgraph selfhosted["Self-hosted (your own GitHub App)"]
        direction LR
        GH1["📄 GitHub PR"]:::gh
        TUN1["🚇 Your tunnel<br>(Tailscale / Cloudflare)"]:::tun
        subgraph box1["🏠 Your machine"]
            direction TB
            APP1["⚙️ leveret-app<br>holds your App key"]:::core
            RUN1["📦 Isolated containers<br>Serena LSP + AI harness"]:::agent
            APP1 --> RUN1
        end
        LLM1["🧠 Your AI provider"]:::store
        GH1 -- "webhook" --> TUN1 --> APP1
        RUN1 -- "prompts + excerpts" --> LLM1
        APP1 -. "review as<br>leveret-you[bot]" .-> GH1
    end

    subgraph proxy["Proxy mode (official leveret-dev App)"]
        direction LR
        GH2["📄 GitHub PR"]:::gh
        RELAY["🔀 Official App + proxy.leveret-dev.io<br>no code · no AI keys"]:::tun
        subgraph box2["🏠 Your machine"]
            direction TB
            APP2["⚙️ leveret-app<br>verifies signature +<br>LEVERET_SERVES"]:::core
            RUN2["📦 Isolated containers<br>Serena LSP + AI harness"]:::agent
            APP2 --> RUN2
        end
        LLM2["🧠 Your AI provider"]:::store
        GH2 -- "webhook" --> RELAY -- "signed delivery +<br>scoped token" --> APP2
        RUN2 -- "prompts + excerpts" --> LLM2
        APP2 -. "review as<br>leveret-dev[bot]" .-> GH2
    end

    classDef gh fill:#6ea8fe,stroke:#3d6fd9,color:#111
    classDef tun fill:#ffc86b,stroke:#cc8f22,color:#111
    classDef core fill:#7ed6a2,stroke:#3d9e6a,color:#111
    classDef agent fill:#c9a0f5,stroke:#9059d1,color:#111
    classDef store fill:#9fd8e3,stroke:#4d9aab,color:#111
```

In proxy mode, `proxy.leveret-dev.io` reads your encrypted `endpoint_jwe` from
`.leveret.yml` and forwards only a signed webhook delivery plus a short-lived,
repository-scoped installation token — pairing cleanly with Cloudflare Tunnels and
Tailscale Funnel. Self-hosting your own App involves no relay at all.

### Local-first modes: Local mode vs. Interactive MCP

```mermaid
flowchart LR
    subgraph localmode["Local mode (no App · no tunnel)"]
        direction LR
        GH3["📄 GitHub repos<br>(pushes, requests,<br>@login review)"]:::gh
        AGENT3["💻 Local agent<br>(optional MCP)"]:::tun
        subgraph box3["🏠 Your machine"]
            direction TB
            APP3["⚙️ leveret-app (local)<br>polls API + 127.0.0.1/mcp"]:::core
            RUN3["📦 Isolated containers<br>Serena LSP + AI harness"]:::agent
            APP3 --> RUN3
        end
        LLM3["🧠 Your AI provider"]:::store
        GH3 -- "poll" --> APP3
        AGENT3 -- "HTTP MCP" --> APP3
        RUN3 -- "prompts + excerpts" --> LLM3
        APP3 -. "comments or<br>pending draft" .-> GH3
    end

    subgraph interactive["Interactive (MCP · no containers)"]
        direction LR
        CLIENT["💻 Your agent client<br>(Claude Code, etc.)"]:::agent
        MCP["🔌 leveret MCP server<br>prompts + context + memory"]:::core
        REPO["📁 Local checkout<br>+ .leveret/memory.jsonl"]:::store
        CLIENT <-- "stdio MCP" --> MCP
        MCP <-- "git history + rulings" --> REPO
    end

    classDef gh fill:#6ea8fe,stroke:#3d6fd9,color:#111
    classDef tun fill:#ffc86b,stroke:#cc8f22,color:#111
    classDef core fill:#7ed6a2,stroke:#3d9e6a,color:#111
    classDef agent fill:#c9a0f5,stroke:#9059d1,color:#111
    classDef store fill:#9fd8e3,stroke:#4d9aab,color:#111
```

Detailed architecture diagrams for each mode live in [docs/app.md](docs/app.md),
[docs/local.md](docs/local.md), and [docs/interactive.md](docs/interactive.md).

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

- **Fastest trial (Local mode):** Configure `local:` in `~/.leveret-app/config.yml` and
  run `LEVERET_RUNNER="node $PWD/dist/runner/runner.js" node dist/app/server.js`.
  See [docs/local.md](docs/local.md).
- **Autonomous GitHub App:** Expose port `8090` (for example `tailscale funnel --bg 8090`),
  start the server with `LEVERET_PUBLIC_URL`, and visit `/setup`.
  See [docs/app.md](docs/app.md).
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

[AGPL-3.0-or-later](LICENSE).
