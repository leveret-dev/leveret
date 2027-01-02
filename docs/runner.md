# Runner, Toolbelt, Sandboxing & Logins

`leveret-runner` executes Leveret's review and verification phases through the vendors'
official agent harnesses (Claude Code, Codex, Grok Build, or Antigravity) inside locked-down
containers, with read-only language-server navigation provided by Serena.

## Contents

- [Supported harnesses at a glance](#supported-harnesses-at-a-glance)
- [Harnesses and the reviewer toolbelt](#harnesses-and-the-reviewer-toolbelt)
- [Runner flags and environment variables](#runner-flags-and-environment-variables)
- [Web access](#web-access)
- [Custom models through Codex](#custom-models-through-codex)
- [Logins](#logins)
- [Custom runner protocol](#custom-runner-protocol)
- [Serena isolation](#serena-isolation)

## Supported harnesses at a glance

| Harness (`--harness`) | Effort range | API key / token env vars | Subscription login file | `--web off` support | Persistent session driver |
| --- | --- | --- | --- | --- | --- |
| `claude` (Claude Code) | `low`–`max` | `ANTHROPIC_API_KEY` or `CLAUDE_CODE_OAUTH_TOKEN` (`_2`, `_3`) | — (use OAuth token) | Yes | `LEVERET_CLAUDE_DRIVER=stream` |
| `codex` (Codex, default) | `off`–`xhigh` | `CODEX_API_KEY` or `OPENAI_API_KEY` | `~/.codex/auth.json` (`LEVERET_CODEX_AUTH`) | Yes | `LEVERET_CODEX_DRIVER=app-server` |
| `grok` (Grok Build) | `low`–`xhigh` | `XAI_API_KEY` | `~/.grok/auth.json` (`LEVERET_GROK_AUTH`) | Yes | `LEVERET_GROK_DRIVER=acp` |
| `antigravity` (Antigravity) | `low`–`xhigh` | `GEMINI_API_KEY` | `~/.gemini/antigravity-acp/acp_token.json` (`LEVERET_ANTIGRAVITY_AUTH`) | Refused (no verifiable web-tool disable) | Native ACP |

## Harnesses and the reviewer toolbelt

### Installing agent harnesses

Build the base container image once, then install the harnesses you plan to use:

```sh
npm run container:build
npx leveret-harness install            # or name specific harnesses: claude codex grok antigravity
```

The `leveret-harness` image contains no harness CLI. `leveret-harness install` runs each
vendor's official installer, at its latest version, inside a container whose home is a
dedicated volume (`leveret-harness-home-<harness>`) and nothing else, so one vendor's
installer cannot touch another harness's files.

A separate no-network container then copies only the CLI's own files (its binaries and the
runtime it unpacks — never its settings, logins, or caches), once per version, into
`<harness>-<version>` inside the `leveret-harness-cli` volume. Running `leveret-harness install`
again updates each harness with its own updater (`claude update`, `codex update`,
`grok update`, `agy update`).

- Each review picks each harness's latest installed version at start and mounts that
  version's paths read-only (volume subpaths: Docker 26+ or a Podman build that supports
  them) into a fresh per-run home. Reviews never share a home, the harness cannot alter
  its CLI or add commands to `PATH`, and an update never changes a running review.
- The version name and SHA-256 of its files are recorded in the reviewer identity.
- The three newest versions of each harness are retained.
- Deleting `leveret-harness-home-<harness>` resets that harness (next install runs its
  installer from scratch); deleting `leveret-harness-cli` resets the CLI store.

### Installing Serena and language servers

Language servers belong to the reviewer, not the reviewed repository. Install Serena and
its language servers into the `leveret-tools` volume once; every review mounts the volume
read-only and refuses runtime downloads:

```sh
npx leveret-serena install             # every default server
npx leveret-serena install go rust     # or only named Serena language-server IDs
```

Before staging anything, `leveret-serena install` prints each server it will download: the
server name, version, source, and license (for example
`php: Intelephense 1.14.4 (npm package; license: ...)`). Servers whose license does not
permit redistribution are downloaded onto your host under your own rights; Leveret never
ships them.

The install uses Serena 2.1.0 and the official installers of the toolchains some servers
require: Go with `gopls`, `rustup` with `rust-analyzer`, a Temurin JDK 21, .NET 10, Deno,
and Lean (`elan`). Servers Serena runs from PyPI get isolated virtual environments on the
volume. Leveret runs no static-analysis engines or dependency scanners; running an install
removes engines put on the volume by older versions.

- **Clean updates:** Each install clears `uv`'s download cache and reinstalls .NET and
  `elan` from scratch (swapping in the new copy only after it succeeds). When the pinned
  Serena version changes, old language servers are dropped and every previously verified
  server is restaged.
- **Offline verification:** Each server is proven to work the way a review runs it: in a
  no-network container with the volume mounted read-only, indexing a small fixture
  project. Only passing servers enter the manifest reviews read; servers that fail offline
  (such as R or Terraform) are listed with the reason.
- **Optional servers:** Servers whose toolchain Leveret does not install (Ruby, Swift,
  Haskell, OCaml, Elixir, Perl, Elm, etc.), alternative backends (`python_ty`), and
  servers requiring local resources (a running Godot editor, a MATLAB license) are tried
  only when explicitly named. Running the command again for specific IDs preserves
  previously verified servers. Run one install at a time while no review is running.
- **Toolchains in review containers:** Review agent containers also mount `leveret-tools`
  read-only at `/lsp` for read-only analysis that runs none of the reviewed project's code
  (such as `go vet`). Standing instructions forbid running project tests, builds, or
  scripts beside harness credentials (tracked in
  [#155](https://github.com/leveret-dev/leveret/issues/155)). Besides the base image's
  Node.js, `git`, `ripgrep`, and `curl`, `PATH` includes the installed toolchains
  (`python3` via `uv`'s managed Python 3.13, `uv`, Go, Rust/cargo, Java 21, .NET, Deno,
  and Lean) with matching environment variables (`JAVA_HOME`, `GOROOT`, etc.). Agents
  cannot write to `/lsp`; caches and virtual environments go under their per-run home or
  `/tmp`. With web access off, Go and Cargo offline flags stay set.
- **Host search tools:** `leveret_grep` and `leveret_find` run `ripgrep` on the host, so
  the host needs `git` and `rg` on `PATH`. The server checks both at startup, logs
  `host commands missing` if absent, and records the gap in `capabilities.host_commands_missing`
  and under **Run environment** in the review summary.
- **Fail-closed index warmup:** By default, autonomous reviews set
  `LEVERET_REQUIRE_INDEXES=1` and fail before model work unless Serena starts and queries
  one representative source file for every detected installed language. Set
  `LEVERET_REQUIRE_INDEXES=0` only for an explicitly degraded run.

## Runner flags and environment variables

`leveret-runner` accepts CLI flags or the environment variables below (CLI wins). The App
passes `review.harness`, `review.model`, and `review.effort` from
[config.yml](configuration.md) as the first three flags:

| Flag | Environment variable | Default |
| --- | --- | --- |
| `--harness` | none | `codex` (`claude`, `codex`, `grok`, `antigravity`) |
| `--model` | none | The harness's own default model |
| `--effort` | none | `medium` (`off`, `minimal`, `low`, `medium`, `high`, `xhigh`, or `max`, mapped to the harness's nearest level) |
| `--max-time` | `LEVERET_RUNNER_MAX_TIME` | `30m` per phase |
| `--container-runtime` | `LEVERET_CONTAINER_RUNTIME` | Auto-detected: `podman`, then `docker` |
| none | `LEVERET_CLAUDE_AUTOUPDATE`, `LEVERET_CODEX_AUTOUPDATE`, `LEVERET_GROK_AUTOUPDATE`, `LEVERET_ANTIGRAVITY_AUTOUPDATE` | `never`; `hourly` or `daily` runs `leveret-harness install <harness>` on that interval (any other value refuses to start) |
| none | `LEVERET_CLAUDE_TELEMETRY`, `LEVERET_CODEX_TELEMETRY`, `LEVERET_GROK_TELEMETRY`, `LEVERET_ANTIGRAVITY_TELEMETRY` | Unset (harness default); `on`/`true`/`1` forces on, `off`/`false`/`0` forces off. Off sets `DISABLE_TELEMETRY` and `DISABLE_ERROR_REPORTING` (Claude Code), `analytics.enabled=false` (Codex), those plus `GROK_TELEMETRY_ENABLED=0` and `GROK_TELEMETRY_TRACE_UPLOAD=0` (Grok Build), and `--disable-telemetry` (Antigravity). With web access off, the egress allowlist also blocks telemetry endpoints. |
| none | `LEVERET_CODEX_DRIVER` | `exec` (`codex exec` / `exec resume` per turn). `app-server` keeps one `codex app-server` process and thread per session, reading limits/filter errors from Codex error codes (#248). |
| none | `LEVERET_CLAUDE_DRIVER` | `print` (`claude -p` / `--resume` per turn). `stream` keeps one `claude -p --input-format stream-json` process per session (#248). |
| none | `LEVERET_GROK_DRIVER` | `print` (`grok -p` / `--resume` per turn). `acp` keeps one `grok agent stdio` process and ACP session per session, reading limits from error code `-32003` and HTTP status, recording thinking (#248). |
| none | `LEVERET_CONTAINER_MEMORY` | `4g` per container (each harness container and the review's Serena container), with no swap beyond it |
| none | `LEVERET_CONTAINER_CPUS` | `2` (or the runtime's CPU count when lower) per harness container; unbounded under rootless Docker/Podman unless the `cpu` cgroup controller is delegated |
| `--discovery-mode` | `LEVERET_DISCOVERY_MODE` | `single` (also supports opt-in `specialized/v1` and `lenses/v1`) |
| `--discovery-scheduler` | `LEVERET_DISCOVERY_SCHEDULER` | `serial/v1` (`bounded-concurrent/v1` for `specialized/v1`; not accepted with `lenses/v1`) |
| `--discovery-concurrency` | `LEVERET_DISCOVERY_CONCURRENCY` | `3` (1 to 16; `bounded-concurrent/v1` only) |
| none | `LEVERET_ACCOUNT_CONCURRENCY` | `8` (at least 1): max sessions in flight on one account across all reviews sharing `LEVERET_POOL_STATE`. In `lenses/v1`, this is the only cap on live lens containers; ensure `LEVERET_CONTAINER_MEMORY` times concurrency fits the host. |
| `--docs name=path` | none | Repeatable; mounts local documentation read-only |
| `--web` | `LEVERET_WEB` | `on` for every agent (`off`: see [Web access](#web-access)) |
| `--web-agent name=on\|off` | `LEVERET_WEB_AGENTS` (comma list, e.g. `verifier=off,correctness=off`) | Repeatable; overrides `--web` for one agent |

`LEVERET_RUNNER_HARNESS`, `LEVERET_RUNNER_MODEL`, `LEVERET_RUNNER_EFFORT`, `--provider`,
`LEVERET_RUNNER_PROVIDER`, `--sandbox`, and `LEVERET_SANDBOX` were removed and are
refused: the harness implies the provider, and harnesses always run in containers.

Each harness runs in the `leveret-harness` image with its CLI mounted read-only into a
per-run home, so host settings, skills, hooks, plugins, and memory never load. Its working
directory holds Leveret's standing instructions and the checkout under `project/`, so the
checkout's own `AGENTS.md`, `CLAUDE.md`, skills, hooks, and settings are treated as
material to review, never as instructions. Without a container runtime, the runner refuses
to start. The container reaches the internet (unless web access is off) but never local
networks.

No Leveret tool executes reviewed-checkout code, and the harness container never executes
it either. See [DESIGN.md](../DESIGN.md#runner-standardization-owner-decision-updated-2026-12-03)
for the full isolation model.

## Web access

Web access is configured per agent. An agent is one harness launch, named as in
`review.routes`: `correctness`, `test-honesty`, and `contract-operability` (the
`specialized/v1` discovery legs), `verifier`, `select`, `merge`, `probe`, and each lens of
`lenses/v1` (named after its file in `agents/lenses/`, such as `contracts`; the lens
`test-honesty` shares the leg's name and setting). `merge` and `probe` inherit `verifier`'s
setting unless explicitly set. In `.leveret.yml`, `verifier: off` also turns `merge` and
`probe` off unless named; the operator cannot override them back on. `single` discovery
runs its review phase under `verifier`'s setting. Unknown names are refused with the valid
list.

Precedence for each agent: `--web-agent` → `LEVERET_WEB_AGENTS` → `--web` → `LEVERET_WEB`
→ `on`.

The trusted base commit's `.leveret.yml` can turn web access **off**, never on (the PR
head's copy is never read):

```yaml
review:
  web: off          # every agent
  webAgents:
    verifier: off   # one agent
```

Setting `on` there changes nothing; any value other than `on` or `off`, or an unknown
agent name, fails the review.

### What `off` enforces

- **Network:** The agent's container reaches only its harness's model provider. A sidecar
  container in the same network namespace runs Leveret's egress proxy
  (`dist/runner/egress-proxy.js`, Node standard library only) on `127.0.0.1:3128` as uid
  `10002` with all capabilities dropped and a read-only root. After local-network blocks,
  the network lock permits outbound traffic (including DNS) only for uid `10002` and
  rejects all other non-loopback packets. The proxy tunnels `CONNECT` (and forwards plain
  HTTP) only to its allowlist, requires TLS ClientHello SNI to match the `CONNECT` host
  (blocking CDN domain fronting), and refuses Encrypted Client Hello (ECH). The proxy
  resolves DNS itself. The harness receives `HTTPS_PROXY`, `HTTP_PROXY`,
  `NO_PROXY=localhost,127.0.0.1`, and `NODE_USE_ENV_PROXY=1`; clients that ignore them
  fail closed.
- **Tools:** Claude Code disables `WebFetch` and `WebSearch`; Codex runs with
  `web_search="disabled"`; Grok Build runs with `--disable-web-search` and
  `GROK_WEB_FETCH=0`. Antigravity has no verifiable switch to remove its web tools
  (`search_web`, `read_url_content`), so the runner refuses an agent with web access off
  routed to Antigravity.
- **Instructions:** Standing instructions inform the agent that web access is off so it
  does not waste turns attempting web calls.

### Provider host allowlist (port 443)

| Harness | Allowlist | Proxy honored (verified) |
| --- | --- | --- |
| Claude Code | `api.anthropic.com`, `platform.claude.com` (subscription token refresh) | Yes (mock provider test and live traffic) |
| Codex | `api.openai.com`, `chatgpt.com` (ChatGPT login backend), `auth.openai.com` (token refresh) | Yes (mock provider test and live traffic) |
| Grok Build | `api.x.ai`, `cli-chat-proxy.grok.com` (subscription login), `auth.x.ai` (token refresh) | Yes (API calls reach proxy; login hosts unverified against live login) |
| Antigravity | `daily-cloudcode-pa.googleapis.com`, `cloudcode-pa.googleapis.com`, `generativelanguage.googleapis.com` (API key), `oauth2.googleapis.com` (token refresh) | Yes (API calls reach proxy; login hosts unverified against live login) |

The host list lives in `HARNESS_PROVIDER_HOSTS` (`src/runner/harness-env.ts`). Base URL
overrides such as `ANTHROPIC_BASE_URL` do not pass the environment allowlist and add no
hosts.

Mixed policies run a harness in two separate containers (one per policy). The run
configuration and audit trace record each agent's policy, its source (`default`, `flag`,
`env`, or `.leveret.yml`), and the allowlist when off.

### Limitations

- Provider-side server tools (if a provider runs search server-side) are outside the
  container. Claude Code and Codex were verified to offer no web tools when off; Grok
  Build's `--disable-web-search` is taken from its CLI help text.
- Provider hosts remain reachable, so a prompt-injected reviewer could still send content
  to its own provider account.
- The uid egress rule is tested under Docker; rootless Podman shares the default user
  namespace but is untested. Leveret refuses to run with web access off if the harness
  itself would run as uid `10002`.
- When a Codex subscription login runs across multiple containers in one review, a token
  expiring within 24 hours is refreshed once in the first container and written back
  before other containers copy it so they do not reuse the same refresh token.

## Custom models through Codex

Set `LEVERET_CODEX_BASE_URL` in the App or runner environment to the API base URL as
seen from the review container (for example, `https://gateway.example/v1`). Select the
provider's exact model ID with `review.model` in [config.yml](configuration.md), a Codex
route's `model`, or the runner's `--model` flag. For example:

```sh
export LEVERET_CODEX_BASE_URL=https://gateway.example/v1
# If authentication is required, set LEVERET_CODEX_API_KEY from your secret store.
npx leveret-runner --harness codex --model vendor/model-id
```

The endpoint must support streaming OpenAI Responses (`POST /responses`) and function
calling. A Chat Completions-only provider needs a Responses-compatible gateway. Both
Codex drivers use the endpoint for every Codex route. Unrouted lens selection steps
reuse the default Codex route instead of requesting a built-in OpenAI model.

Use `LEVERET_CODEX_API_KEY` for bearer authentication, or omit it for an unauthenticated
endpoint. For named accounts, set `variable: LEVERET_CODEX_API_KEY` and supply the key
through the account's `env` or `file`. Bearer authentication requires an HTTPS
endpoint. With `--web off`, the egress proxy allows only
the configured provider host and port for Codex. Use a DNS name in HTTPS URLs so the
proxy can verify the TLS server name. Codex disables built-in web search for custom
providers.

External endpoints need an IPv4 address reachable from the review container. The
container network policy blocks access to the runner host, private networks, and
non-loopback IPv6.

## Logins

API keys pass through from the server's environment:

- **Claude Code:** `ANTHROPIC_API_KEY` or `CLAUDE_CODE_OAUTH_TOKEN`
- **Codex:** `CODEX_API_KEY` or `OPENAI_API_KEY`
- **Grok Build:** `XAI_API_KEY`
- **Antigravity:** `GEMINI_API_KEY`

Up to two additional Claude subscription accounts can be set via `CLAUDE_CODE_OAUTH_TOKEN_2`
and `CLAUDE_CODE_OAUTH_TOKEN_3` (from `claude setup-token`). They automatically form a
`reset-aware` pool for every phase on a single Claude route without an explicit account
(`ANTHROPIC_API_KEY` disables this pool). For full multi-account pools across any harness,
use `accounts` and `review.routes` in [config.yml](configuration.md).

Without environment variables, the runner gives the harness a private copy of the host's
subscription login file in its per-run home:

| Harness | Default login file | Override env var |
| --- | --- | --- |
| Codex | `$CODEX_HOME/auth.json` (`~/.codex/auth.json`) | `LEVERET_CODEX_AUTH` |
| Grok Build | `$GROK_HOME/auth.json` (`~/.grok/auth.json`) | `LEVERET_GROK_AUTH` |
| Antigravity | `~/.gemini/antigravity-acp/acp_token.json` | `LEVERET_ANTIGRAVITY_AUTH` |

After a review, a rotated Codex login copy is written back to the host file only when it
still names the same account. Grok Build and Antigravity copies are never written back
(Leveret cannot verify their account), which the runner logs to stderr; a rotation there
may log the host out.

When Leveret runs as root, the harness runs as uid `10001`, so the checkout and `--docs`
paths must be readable by other users.

> **Security & Terms note:** A harness can read its own login inside its container, so a
> prompt-injected reviewer could exfiltrate it. Use scoped or throwaway API keys where
> possible. **Subscription logins are supported at your own risk.** Check your service
> provider's Terms and Conditions before using subscription logins or multi-account
> pooling, as they may not be allowed by them. Using a dedicated account for it *may* be
> fine, depending on the provider, even when pooling isn't.

## Custom runner protocol

A custom `LEVERET_RUNNER` command is the escape hatch for bringing your own harness. It
receives:

- Required inputs: `LEVERET_REPO`, `LEVERET_BASE`, `LEVERET_CHANGE_MANIFEST`,
  `LEVERET_EVIDENCE_PACK` + `LEVERET_EVIDENCE_PACK_SHA256`,
  `LEVERET_GUIDANCE` + `LEVERET_GUIDANCE_SHA256`, `LEVERET_WORK_ITEM`
- Mode and routing: `LEVERET_DISCOVERY_MODE`, `LEVERET_DISCOVERY_SCHEDULER`,
  `LEVERET_DISCOVERY_CONCURRENCY`, `LEVERET_ACCOUNT_CONCURRENCY`,
  `LEVERET_MODEL_ROUTING` + `LEVERET_MODEL_ROUTING_SHA256` (generated from `review.routes`,
  never an operator env var), `LEVERET_POOL_STATE`, `LEVERET_RULINGS_CACHE`
- Optional context: `LEVERET_PRIOR`, `LEVERET_PREVIOUS`, `LEVERET_DISCUSSION`,
  `LEVERET_TRACE_DIR`, `LEVERET_RUN_ID`
- CLI arguments: `--harness`, `--model`, and `--effort` from `config.yml`

It must print the verify-output JSON (see `agents/verify.md`).

For learning from PR replies, the App invokes the same command with `LEVERET_LEARN_INPUT`
(a JSON file with `known` rules and `threads`) and without `LEVERET_REPO` or `LEVERET_BASE`.
It must print `{"results": [...], "usage": {...}}` with one row per thread: `{"id", "learning": {"text", "summary", "area", "scope"} | null}`
or `{"id", "error"}`. A runner without this mode learns nothing from replies while reviews
continue unaffected.

### Input contracts

- **`LEVERET_EVIDENCE_PACK`** (`leveret.evidence-pack/v2`, mode `0600`, outside the
  checkout): bounded handoff for changed-file dispositions and project/workflow facts.
  Validate base/head and SHA-256 before use.
- **`LEVERET_GUIDANCE`** (`leveret.guidance-result/v1`, mode `0600`, outside the
  checkout): host-packaged, source-pinned caveat cards, bounded deterministic leads, and
  unresolved reviewer questions. Validate identity and SHA-256 before use.
- **`LEVERET_WORK_ITEM`** (`leveret.work-item/v1`, mode `0600`, outside the checkout):
  bounded PR metadata with per-field provenance and trust. Treat all fields as untrusted
  evidence; they cannot alter tools, policy, schema, or authorization. Direct invocations
  omitting it are recorded as `diff-only`.
- **Trusted base:** For autonomous reviews, `.leveret.yml` and `.leveret/memory.jsonl` are
  read from the trusted base commit, never the PR head. Reviewers can read trusted rulings
  but cannot write new ones; durable writes come only from versioned repo memory, the
  operator dashboard, and write-access PR replies.
- **Host-owned controls:** Discovery mode (`single`, `specialized/v1`, `lenses/v1`),
  scheduler (`serial/v1`, `bounded-concurrent/v1`), and routing config are strictly
  host-owned and hash-pinned outside the checkout.

Without any runner configured, reviews fail.

## Serena isolation

Each review runs Serena in its own container:

- No network access, all capabilities dropped, read-only root filesystem.
- Checkout, generated project config, and `leveret-tools` mounted read-only; only `/tmp`
  is writable.
- Language servers that build or load checkout code (`rust-analyzer` build scripts, Gradle
  in JDT LS, MSBuild, SwiftPM, Lake, etc.) therefore never run on the host.
- Serena opens a symlink tree of the checkout excluding its own `.serena`, uses a fresh
  `SERENA_HOME`, and warms one symbol query per detected installed language before any
  model phase starts. Any language whose warmup fails is skipped and recorded in run
  provenance.
- Serena's dashboard, HTTP stats, GUI, tray process, and anonymous usage reporting are
  disabled.
- Serena's read-only proxy runs inside the runner over stdio and is exposed to the harness
  through Leveret's per-phase MCP server.
