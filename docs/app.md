# Leveret as a GitHub App

Autonomous reviews for teams and organizations: install once, and every pull request gets
reviewed.

> **Looking for a faster solo setup?** Try [Local mode](local.md) — no GitHub App, webhook,
> or public URL required.

## Contents

- [Getting started](#getting-started)
- [Official GitHub App (zero-knowledge proxy)](#official-github-app-zero-knowledge-proxy)
- [Create your own GitHub App (self-hosted)](#create-your-own-github-app-self-hosted)
- [Manual reviews](#manual-reviews)
- [How it works](#how-it-works)
- [Manual App creation (alternative to /setup)](#manual-app-creation-alternative-to-setup)
- [Further reference](#further-reference)

## Getting started

**Prerequisites:** Node 22.19+, `git`, `rg` (ripgrep), Docker (26+) or Podman, and a login
or API key for one of the supported agent harnesses (Claude Code, Codex, Grok Build, or
Antigravity).

### 1. Build Leveret, the container image, harnesses, and toolbelt

```sh
git clone https://github.com/leveret-dev/leveret && cd leveret
npm install && npm run build
npm run container:build
npx leveret-harness install            # or name specific harnesses: claude codex grok antigravity
npx leveret-serena install             # or named languages, e.g.: npx leveret-serena install go rust
```

Log in once with your harness on the host (for example `codex login`), or set its API key
in the server's environment. See [Harnesses, toolbelt, and logins](runner.md) for volume
details, language-server licensing, `LEVERET_REQUIRE_INDEXES`, and credential handling.

### 2. Make the machine reachable for webhooks

Any HTTPS endpoint forwarding to `http://127.0.0.1:8090` works — a standard reverse proxy
(such as Caddy, nginx, or Traefik) on a server you already run is fully supported.

Because the URL only needs to be reachable from the Leveret proxy (or GitHub in
self-hosted mode), setting up a full reverse proxy and DNS/TLS can be overkill. Tunnels
are convenient alternatives, and both approaches are equally supported:

- **Tailscale Funnel** (stable HTTPS URL, nothing else to run):

  ```sh
  tailscale funnel --bg 8090
  ```

- **Cloudflare Tunnel:**

  ```sh
  cloudflared tunnel --url http://127.0.0.1:8090
  ```

- **smee.io** (quick local test for **self-hosted GitHub App mode only** — smee.io relays
  POST requests only, so it does not work with the official proxy's `GET /.well-known/leveret`
  readiness check):

  ```sh
  npx -y smee-client -u https://smee.io/YOUR_CHANNEL -t http://127.0.0.1:8090/
  ```

### 3. Connect GitHub

Choose how GitHub reaches your server:

- **Standard approach — [Official GitHub App (zero-knowledge proxy)](#official-github-app-zero-knowledge-proxy):**
  Install [`leveret-dev`](https://github.com/apps/leveret-dev) and skip registering or
  maintaining your own GitHub App. Pairs seamlessly with Cloudflare Tunnels and Tailscale
  Funnel.
- **More self-hosted approach — [Create your own GitHub App (self-hosted)](#create-your-own-github-app-self-hosted):**
  Register and brand your own GitHub App with no external relay at all.

Both approaches are **equally private**: your repository checkouts, language servers, and
AI credentials stay on your machine. The proxy never clones your repository, fetches pull
request diffs, or holds your AI keys (webhook events pass through in memory, with only
minimal operational logging for debugging), your endpoint URL is asymmetrically encrypted
in `.leveret.yml`, and the proxy itself is open source under AGPL-3.0 at
[`leveret-dev/proxy`](https://github.com/leveret-dev/proxy).

## Official GitHub App (zero-knowledge proxy)

This is the standard way to run Leveret as a GitHub App. The official
[Leveret](https://github.com/apps/leveret-dev) App (`leveret-dev[bot]`) uses a
zero-knowledge proxy at `https://proxy.leveret-dev.io/hook` (open source under AGPL-3.0
at [`leveret-dev/proxy`](https://github.com/leveret-dev/proxy)). It forwards only a signed
webhook delivery and a short-lived, repository-scoped installation token to your box. Your
endpoint URL is asymmetrically encrypted (`endpoint_jwe`) in `.leveret.yml` so it stays
private from others even in public repositories, and the proxy never clones your
repository, fetches pull request diffs, or holds your AI credentials.

```mermaid
flowchart TD
    GH["📄 GitHub PR / comment / reply"]:::gh
    PROXY["🔀 Official leveret-dev App +<br>proxy.leveret-dev.io<br>(no repo clones · no AI keys)"]:::tun
    TUN["🌐 HTTPS endpoint<br>(reverse proxy / Cloudflare / Tailscale)"]:::tun
    LLM["🧠 Your AI provider"]:::store

    subgraph box["🏠 Your machine — leveret-app (proxy mode)"]
        direction TB
        WK["🔐 /.well-known/leveret +<br>Ed25519 signature, timestamp,<br>sealed hash &amp; LEVERET_SERVES check"]:::core
        CO["📦 Throwaway checkout +<br>evidence pack + guidance"]:::core
        RUN["🤖 leveret-runner<br>isolated Serena LSP + AI harness containers"]:::agent
        LEARN["🧠 Learn agent → operator-learnings/"]:::store
        WK --> CO --> RUN
        WK --> LEARN --> RUN
    end

    GH -- "webhook" --> PROXY
    PROXY -- "reads encrypted endpoint_jwe<br>from .leveret.yml" --> GH
    PROXY -- "signed delivery +<br>short-lived repo token" --> TUN --> WK
    CO -- "clone PR head<br>(scoped token)" --> GH
    RUN -- "prompts + excerpts" --> LLM
    RUN -. "posts review directly<br>as leveret-dev[bot]" .-> GH

    classDef gh fill:#6ea8fe,stroke:#3d6fd9,color:#111
    classDef tun fill:#ffc86b,stroke:#cc8f22,color:#111
    classDef core fill:#7ed6a2,stroke:#3d9e6a,color:#111
    classDef agent fill:#c9a0f5,stroke:#9059d1,color:#111
    classDef store fill:#9fd8e3,stroke:#4d9aab,color:#111
```

1. **Generate `.leveret.yml`** at `https://proxy.leveret-dev.io/setup` (or via the
   [local CLI guide](https://github.com/leveret-dev/proxy/blob/main/docs/manual-setup.md))
   using the base HTTPS URL that reaches your server from step 2 (for example,
   `https://leveret.example.ts.net` — without a `/hook` path), and commit the `relay`
   section to your repository's default branch (preserving any existing settings):

   ```yaml
   relay:
     endpoint_jwe: "eyJ...compact-jwe"
   ```

2. **Start the server** without local GitHub App credentials. `LEVERET_SERVES` is the
   final destination-side authority (comma-separated repository globs). Save a small
   start script (for example `start-leveret.sh`) and run `sh start-leveret.sh`:

   ```sh
   #!/bin/sh
   set -eu

   export LEVERET_SERVES='your-owner/*'
   export LEVERET_RELAY_SIGNING_KEYS='{"sig-2026-08-23":{"crv":"Ed25519","x":"0O-SD4D0p7MSoKL3njPV4rvkJXDM9DAKC7sKPXlwGnc","kty":"OKP"}}'
   export LEVERET_RUNNER="node $PWD/dist/runner/runner.js"

   exec node dist/app/server.js
   ```

   (`LEVERET_RELAY_BOT_LOGIN` defaults to `leveret-dev[bot]`, and `runner.command` can
   also be set in [config.yml](configuration.md) instead of `LEVERET_RUNNER`.)

3. **Install** the official [`leveret-dev`](https://github.com/apps/leveret-dev) GitHub
   App on your repositories.
4. **Open a pull request.** Done — the review arrives as tiered inline comments plus a
   walkthrough summary from `leveret-dev[bot]`.

> **Note for earlier installs:** The shared App was previously named `leveret-ai`. If your
> environment still sets `LEVERET_RELAY_BOT_LOGIN='leveret-ai[bot]'`, update it to
> `leveret-dev[bot]` (or remove it) and restart so `@leveret-dev review` and earlier
> reviews are recognized.

Your box answers `/.well-known/leveret?repo=…&iid=…` only for served repositories. On
every delivery it verifies the proxy signature, 5-minute timestamp window, raw body,
repository, installation, event, delivery ID, and sealed-configuration hash before using
the bearer token. Raw webhook bodies are never persisted; a job's token lives only in its
mode-`0600` journal entry until the job completes.

Keep `LEVERET_RELAY_SIGNING_KEYS` host-owned and install rotating public keys before their
`kid` becomes current. Optional runner tuning goes in
[config.yml](configuration.md).

## Create your own GitHub App (self-hosted)

If you want zero external relay at all — or want a custom-branded bot name such as
`leveret-acme[bot]` — register your own GitHub App directly against your server.

1. **Start the server** with the public URL from step 2 (save as `start-leveret.sh` and
   run `sh start-leveret.sh`, or put `server.publicUrl` and `runner.command` in
   [config.yml](configuration.md)):

   ```sh
   #!/bin/sh
   set -eu

   export LEVERET_PUBLIC_URL='https://YOUR-PUBLIC-URL'
   export LEVERET_RUNNER="node $PWD/dist/runner/runner.js"

   exec node dist/app/server.js
   ```

2. **Create and install your App:** Open `https://YOUR-PUBLIC-URL/setup` in a browser
   (with smee, browse the server directly at `http://SERVER-ADDRESS:8090/setup`). Add
   `?org=NAME` to create an organization-owned App.

   Enter your account or organization handle (GitHub App names are globally unique;
   leading with `Leveret`, such as `Leveret acme`, posts reviews as `leveret-acme[bot]`),
   click **Create the App on GitHub**, and confirm.

   On the confirmation page:
   - Upload `assets/logo.png` as the App's avatar (GitHub manifests do not include an
     avatar field).
   - Install the App on your repositories.

3. **Open a pull request.** Done — the review arrives as tiered inline comments plus a
   walkthrough summary.

Credentials are stored on disk under `~/.leveret-app` (mode `0600`) and never leave your
machine. For creating the App without `/setup`, see
[Manual App creation](#manual-app-creation-alternative-to-setup).

## Manual reviews

Automatic reviews on PR events run only when both the server and the repository allow them
(both default to `true`). To switch to on-demand reviews server-wide (`config.yml`) or per
repository (`.leveret.yml` on the PR's base commit):

```yaml
review:
  auto: false
```

The server setting applies on the next PR event without a restart. When disabled for a
repository only, Leveret posts one comment on PR open explaining how to request a review.

### Pull request commands

Users with write, maintain, or admin access can comment on a PR (open or merged; closed
unmerged PRs are ignored):

| Command | Effect |
| --- | --- |
| `@<app> review` | Reviews the current head using normal incremental rules. Overrides `review.auto: false` and `review.skipTitle`. |
| `@<app> full review` | Ignores the last completed review and reviews the entire PR diff while still judging earlier threads. |
| `@<app> resume` | Same as `@<app> review`; lifts an active-development pause (below). |

The comment must contain only the mention and command (case and spacing ignored). Leveret
acknowledges immediately with 👀. Setting `review.enabled: false` disables all reviews and
commands.

> **App permissions:** Commands require the `issue_comment` event and **Issues: Read &
> write** (for the 👀 reaction). Apps created via `/setup` include both; for older Apps,
> update **Permissions & events** and accept the new permissions on each installation.

### One review of a pull request at a time

Leveret never runs two reviews of the same PR simultaneously (within one instance or
across a blue/green pair, coordinated via `$LEVERET_DATA/instances/<port>.sock`):

- **Automatic trigger while a review is running** (push, reopened, ready-for-review):
  Leveret assumes active development, pauses follow-up automatic reviews, and posts one
  comment naming `@<app> resume` and `@<app> review`. The in-flight review still finishes.
  Redeliveries of the same head do not pause.
- **Manual trigger while a review is running** (`@<app> review`, `full review`, `resume`,
  or dashboard retry): queues behind the active review and posts one notice. Multiple
  queued requests merge (`full review` wins). When the active review finishes, the queued
  request reviews the newest head incrementally.

Any manual review lifts a pause. Pause state is persisted in `$LEVERET_DATA/paused/` and
cleared when the PR closes or merges.

## How it works

```mermaid
flowchart TD
    PR["📄 Pull request opened / pushed"]:::gh
    T["🚇 Tunnel — funnel / smee / cloudflared"]:::tun
    REPLY["💬 Human reply on a finding"]:::gh
    REV["📋 Posted review: tiered comments + walkthrough"]:::gh

    subgraph your["🏠 Your machine — leveret-app server"]
        direction LR
        subgraph det["deterministic"]
            direction TB
            WH["📥 Webhook receiver<br>signature check"]:::core
            CO["📦 Throwaway checkout<br>of the PR head"]:::core
            SCAN["🔍 evidence pack<br>+ guidance rules"]:::core
            WH --> CO --> SCAN
        end
        subgraph ag["agents — your model & credentials"]
            direction TB
            RUN["🤖 leveret-runner"]:::agent
            RA["🐇 Review agent<br>discovery"]:::agent
            VA["⚖️ Verification agent<br>refute or evidence"]:::agent
            RUN --> RA --> VA
        end
        FEED[("🧠 learn-feed.jsonl")]:::store
        LA["🧠 Learn agent<br>a standing rule or none"]:::agent
        OL[("📚 operator-learnings/")]:::store
        SCAN --> RUN
        WH --> FEED
        WH --> LA --> OL --> RUN
    end

    PR --> T
    REPLY --> T
    T --> WH
    VA --> REV
    classDef gh fill:#6ea8fe,stroke:#3d6fd9,color:#111
    classDef tun fill:#ffc86b,stroke:#cc8f22,color:#111
    classDef core fill:#7ed6a2,stroke:#3d9e6a,color:#111
    classDef agent fill:#c9a0f5,stroke:#9059d1,color:#111
    classDef store fill:#9fd8e3,stroke:#4d9aab,color:#111
```

### Pipeline stages

- **Webhook receiver:** Verifies the HMAC signature and acknowledges immediately.
  Subscribes only to `pull_request`, `pull_request_review_comment`, and `issue_comment`.
- **Checkout and evidence pack:** Clones the PR head into a temporary directory and builds
  the deterministic evidence pack (file dispositions, project/workflow facts, caveat
  cards, and guidance rules). No static-analysis engine runs.
- **Runner & discovery modes:** `leveret-runner` drives an official agent harness inside
  an isolated container:
  - `single` (default): one discovery phase covering five lenses and cross-file blast
    radius, followed by verification.
  - `specialized/v1` (opt-in): three packaged discovery legs (serial or bounded
    concurrent) followed by verification.
  - `lenses/v1` (opt-in): twelve specialized lenses (`agents/lenses/`). A `select`
    session picks applicable lenses (respecting Git/Linguist attributes checked at both
    base and head so a PR cannot exclude its own code). Selected lenses run concurrently
    up to `review.accountConcurrency`, followed by code-identity + `merge` cause
    grouping, truth `probe` (checking prior write-access decisions), and reachability
    `gate` (verifying reachability, impact, and whether the change introduced the defect).
    Sessions blocked by provider cybersecurity filters are resumed (where supported) or
    failed over to another harness; blocked lenses are honestly marked `not run` rather
    than clean.
- **Posted review:** Actionable in-diff defects introduced by the change (`critical`,
  `major`, `minor`) publish as inline comments (most severe first), with optional
  committable `suggestion` blocks validated for syntax and hunk bounds. The walkthrough
  summary (`## 🐇 Leveret review`) reports scope, counts by tier, and collapses out-of-diff
  findings, pre-existing defects, test gaps, docs findings, nits, and run details into
  `<details>` blocks. Each finding appears in one place only.
- **Incremental re-reviews:** After a complete review, later pushes review only files
  whose own change differs (ignoring pure rebase line shifts), using the review cache or
  the App's newest completed review marker. If more than half the PR's changed lines
  changed since the last review, Leveret runs a full review. Open threads and human
  replies are re-evaluated on the next push.
- **Replies & decisions:** Human replies on open findings are weighed as untrusted
  evidence against the code; fixed threads receive verification replies. For `lenses/v1`
  truth probes and gates, Leveret also reads write-access comments on the PR and up to 10
  referenced issues/PRs in the same repo so already-decided trade-offs are respected
  (never withholding security or data-loss defects unless previously rejected).
- **Quiet period (`review.settle`):** Waits 2 minutes (configurable) with no new push,
  review request, or reply before starting, coalescing bursty pushes. Operator retries
  start immediately.
- **Learning from replies:** Write-access replies on findings are logged to
  `learn-feed.jsonl` and analyzed two minutes later by the `learn` agent to extract
  standing repository rules (with `area`, one-line `summary`, and optional path `scope`).
  Rules are organized into topic files (`learnings/index.md` and
  `learnings/<area>-<topic>.md`) in the runner's working directory outside the checkout,
  and can be edited or deleted in the [operator dashboard](dashboard.md).

## Manual App creation (alternative to /setup)

1. Go to **GitHub → Settings → Developer settings → GitHub Apps → New GitHub App**.
2. Name it `Leveret <your-handle>` and upload `assets/logo.png` as the avatar. Set the
   webhook URL to your public URL and generate a webhook secret (`openssl rand -hex 32`).
3. Permissions: **Pull requests: Read & write**, **Contents: Read-only**,
   **Issues: Read & write**. Events: **Pull request**, **Pull request review comment**,
   **Issue comment**.
4. Create the App, note the App ID, generate a private key, and install it on your repos.
5. Start the server with explicit credentials (environment variables override stored
   credentials; save as `start-leveret.sh` with mode `0600` or load from a systemd
   `EnvironmentFile`):

```sh
#!/bin/sh
set -eu

export LEVERET_APP_ID='12345'
export LEVERET_PRIVATE_KEY_PATH='/path/to/app.pem'
export LEVERET_WEBHOOK_SECRET='...'
export LEVERET_RUNNER="node $PWD/dist/runner/runner.js"

exec node dist/app/server.js
```

## Further reference

- [Server configuration & multi-account pools](configuration.md) — `config.yml`, live
  reload, pool strategies, rate-limit backoff, and accounts
- [Runner, toolbelt, sandboxing & logins](runner.md) — harness installation, Serena LSP,
  flags, egress proxy (`--web off`), credentials, and custom runners
- [Operator dashboard & Prometheus metrics](dashboard.md) — live pipeline view,
  transcripts, token/cost/quota tracking, learnings editor, and `/metrics`
- [Production operations](operations.md) — graceful restarts, blue/green deploys, review
  cache, and private audit traces
