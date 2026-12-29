# Server Configuration

Leveret reads its host-owned settings from a single YAML file: `$LEVERET_DATA/config.yml`
(or the path set in `LEVERET_CONFIG`). Nothing in a reviewed repository can override these
settings.

## Contents

- [Quick section reference](#quick-section-reference)
- [Example configuration](#example-configuration)
- [Reloading and precedence](#reloading-and-precedence)
- [Models and effort](#models-and-effort)
- [Route pools and strategies](#route-pools-and-strategies)
- [Account concurrency and rate limits](#account-concurrency-and-rate-limits)
- [Accounts](#accounts)
- [Audit and isolation](#audit-and-isolation)

## Quick section reference

| Section | Purpose | Reload behavior | Key constraints |
| --- | --- | --- | --- |
| `schema` | Must be `leveret.server-config/v1` | Hot-reloaded | Required |
| `server` | `port`, `publicUrl` | `port` needs restart | `port`: 1–65535 (omit for blue/green) |
| `runner` | Command, timeouts, container runtime/CPU/memory, `requireIndexes` | `containerRuntime` needs restart | `timeout` default `180m`; `phaseMaxTime` default `30m` |
| `review` | `auto`, `settle`, default harness/model/effort, `maxEffort`, `discovery`, `accountConcurrency`, `web`, `webAgents`, `routes`, `cache` | Hot-reloaded per review & `SIGHUP` | `accountConcurrency` default `8`; `settle` default `2m` |
| `local` | Local-mode polling, token source, `publish` (`comment`/`draft`), `commandsFrom`, `repositories` | `repositories` & `poll` hot-reload; `token` & `publish` need restart | `poll`: `10s`–`24h`; see [docs/local.md](local.md) |
| `history` | `days` to keep finished reviews and transcripts | Hot-reloaded | `1`–`3650` (default `30`) |
| `dashboard` | `sessionDays` inactivity lifetime | Read at dashboard startup | `1`–`365` (default `7`) |
| `prices` | Per-model USD/1M token overrides + optional `longContext` | Hot-reloaded (recalculates on load) | Overrides shipped `src/app/prices.ts` |
| `accounts` | Named credential references (`env`, `file`, or `login`) | Hot-reloaded | Never stores raw secrets; `file` must be mode `0600` |

## Example configuration

Most settings correspond to one environment variable documented in the
[Runner reference](runner.md). `review.harness`, `review.model`, and `review.effort` are
passed to the runner as `--harness`, `--model`, and `--effort`, and `review.routes` is
written as a routing file for each review. The runner's own checks validate every setting.
To parameterize the file per host, template it.

```yaml
schema: leveret.server-config/v1
server:
  port: 8090                     # PORT; read at startup, a change needs a restart
  publicUrl: https://leveret.example.ts.net
runner:
  command: node /opt/leveret/dist/runner/runner.js
  timeout: 180m                  # the whole runner (LEVERET_RUNNER_TIMEOUT_MS); raise it for lenses/v1,
                                 # which runs a session per lens, as many at once as the account limit allows
  phaseMaxTime: 30m              # each phase (LEVERET_RUNNER_MAX_TIME)
  containerRuntime: docker
  containerMemory: 8g
  containerCpus: 2
  requireIndexes: true
history:
  days: 30                       # how long finished reviews, with their transcripts, are kept
review:
  auto: true                     # allow automatic reviews where the repository also allows them
  settle: 2m                     # quiet time (no push, review request or reply) before a review starts
                                 # (LEVERET_SETTLE_MS; 0 starts at once)
  harness: codex
  model: gpt-6.2-sol
  effort: medium
  maxEffort: medium              # every route runs at this or lower, where its harness allows
  discovery: { mode: specialized/v1, scheduler: bounded-concurrent/v1, concurrency: 3 }   # scheduler and concurrency: specialized/v1 only
  accountConcurrency: 8          # sessions in flight on one account, over all reviews on the host
                                 # (LEVERET_ACCOUNT_CONCURRENCY)
  web: on
  webAgents: { correctness: off }
  routes:                        # each a pool; specialized/v1 or lenses/v1 (a lens, select, merge and probe are phases too); unlisted phases use the default route (merge and probe: the verifier's)
    verifier:
      strategy: failover         # failover, round-robin, load-balance, reset-aware or
                                 # vendor-fallback-reset-aware
      routes:                    # at least one
        - { harness: claude, model: claude-opus-5-5, effort: high, account: claude-personal }
        - { harness: claude, model: claude-opus-5-5, effort: high, account: claude-work }
        - { harness: codex, model: gpt-6.2-sol, effort: high, account: codex-main }
    correctness: { strategy: failover, routes: [{ harness: claude, model: claude-opus-5-5, effort: medium }] }
    # lenses/v1 only: the merge only answers same or different, so a cheaper model; the probe judges code, so leave it on the verifier's strong pool
    merge: { strategy: failover, routes: [{ harness: claude, model: claude-sonnet-5-5, effort: medium }] }
  cache: true
dashboard:
  sessionDays: 7                 # how long a dashboard sign-in lasts unused; read at its start
prices:                          # USD per million tokens, per model as its harness names it; replaces the shipped entry
  claude-opus-5-5: { input: 4, cacheRead: 0.2, cacheWrite: 8, output: 20 }
  my-model:
    { input: 1, cacheRead: 0.1, cacheWrite: 1.25, output: 5,
      longContext: { above: 200000, input: 2, cacheRead: 0.2, cacheWrite: 2.5, output: 7.5 } }
accounts:                        # where each secret lives, never the secret itself
  claude-personal: { harness: claude, variable: CLAUDE_CODE_OAUTH_TOKEN, env: CLAUDE_TOKEN_PERSONAL }
  claude-work: { harness: claude, variable: CLAUDE_CODE_OAUTH_TOKEN, file: /etc/leveret/claude-work.token }
  codex-main: { harness: codex, login: /var/lib/leveret/codex-main/auth.json }
```

For local-mode settings (`local:`), see [docs/local.md](local.md).

## Reloading and precedence

- **Reload without a restart.** The server re-reads the file at the start of every review
  and on `SIGHUP`. A review in flight keeps the settings it started with. A file that does
  not load is rejected whole, and so is a file deleted after one loaded: the server keeps
  the last good settings and logs why. `server.port` and `runner.containerRuntime` (which
  harness updates use) are read once at startup. The log reports changes that need a
  restart.
- **One source per setting.** A setting made both in the file and in the environment stops
  the server from starting (or a reload from applying) instead of silently picking one. At
  startup the server warns about each setting still made in the environment; move it into
  the file. Secrets (provider tokens, the App key) stay in the environment or their own
  files, never in `config.yml`.
- **File-only settings.** `LEVERET_RUNNER_HARNESS`, `LEVERET_RUNNER_MODEL`,
  `LEVERET_RUNNER_EFFORT`, `LEVERET_MODEL_ROUTING`, and `LEVERET_MODEL_ROUTING_SHA256`
  were removed: with any of them set, the server refuses to start and names the key to use
  instead (`review.harness`, `review.model`, `review.effort`, `review.routes`). Move them
  into the file and point `LEVERET_CONFIG` at it. A runner command (`runner.command` or
  `LEVERET_RUNNER`) that carries `--harness`, `--model`, `--effort`, or a `--discovery-*`
  flag is refused the same way.

## Models and effort

- **Default model.** Without `review.model` (or a route's `model`), the harness runs its
  own default model: no model flag reaches it. The runner's records (usage, audit trace,
  and the review's run configuration) name such a model `harness default` with the harness
  CLI version that picked it, such as `harness default (codex-0.173.0)`, so runs on two
  CLI versions stay apart; the App's effective-configuration record, written before the
  runner starts, says `harness default`. Lens selection still defaults to the harness's
  small model (`haiku` on Claude Code, `gpt-6-luna` on Codex).
- **Maximum effort.** `review.maxEffort` (`LEVERET_MAX_EFFORT`) caps the effort of every
  agent, on its own pool or the default route, every member of a pool alike: a route above
  it runs at the cap. Only a value off Leveret's scale (`off`, `minimal`, `low`, `medium`,
  `high`, `xhigh`, `max`) is refused.
- **Effort per harness.** After the cap, the runner maps each route's effort to the nearest
  level its harness takes, never above it unless the harness takes nothing that low:
  - Codex: `off` to `xhigh` (`max` runs at `xhigh`)
  - Claude Code: `low` to `max` (`off` and `minimal` run at `low`)
  - Grok Build and Antigravity: `low` to `xhigh`

  Each attempt in the run configuration's `usage.attempts`, and the audit's
  `request_metadata`, records both the route's `effort` and the level the harness ran at
  (`effectiveEffort`, `effective_effort`).

## Route pools and strategies

> **Terms and Conditions:** Check your service provider's Terms and Conditions before
> using multi-account pooling or subscription logins, as they may not be allowed by them.
> Using a dedicated account for Leveret *may* be fine, depending on the provider, even when
> pooling isn't.

Every route is a `strategy` and a list of `routes` (members), each naming a harness,
optional model, effort, and optional account. A phase without an entry runs on the default
harness, model, and effort as a one-member pool.

The strategy picks the member for each session (each phase attempt), skipping members that
are out:

| Strategy | Selection behavior |
| --- | --- |
| `failover` | Takes the first available member; returns to earlier members once their cooldown expires. |
| `round-robin` | Takes the next member in turn across reviews. |
| `load-balance` | Takes the member (harness, account, model, and effort) with the fewest sessions in flight on the host. |
| `reset-aware` | Takes the member whose account would waste the most weekly quota if left idle (remaining share divided by time until reset). Ranks the whole pool regardless of harness. |
| `vendor-fallback-reset-aware` | Stays on the harness of the first available member, ranks only members on that harness by weekly quota, and falls back to the next harness only once all members on the current harness are out or full. |

Each session's last report of its account's weekly quota and reset time (Claude Code
reports both; other harnesses do not yet) is saved to the host's pool state. A member
whose account has no report, or whose window has reset since, counts as a fresh, unused
week so it is tried and its quota learned whenever no account has more to lose. Both
reset-aware strategies put quota ahead of listed model order, which settles ties only.

### Member cooldowns and failover

- **Usage or rate limit:** Takes that member's account (its harness and account, or the
  host's login for its harness) out for 15 minutes across every member and phase on that
  account, and the session moves on.
- **Model without capacity:** Takes only that model out (at every effort); other models on
  the same account stay in.
- **Cybersecurity filter block:** A session blocked by the provider's cybersecurity filter
  and not resumed moves on to a member on another harness without taking any member out.
- **Startup or empty exit:** A harness that ends before doing anything uses the phase's
  retry like any other failure; a session that will not resume starts over on the same
  member without using the retry. A member that fails to start (missing account secret,
  container failure, or harness exiting with no retry left) is out for 15 minutes for this
  review only (other models on its account stay in).
- **Returning to members:** A phase returns to a member a limit moved it off once its
  cooldown is up, and never to one it moved off for another reason. When every member is
  out, a phase's first session tries the one limited longest ago; once it has moved off
  all of them it waits for the last one a limit stopped, or fails when none was.

Every review on the host shares limit times, round-robin turns, in-flight sessions, and
weekly quotas through `$LEVERET_DATA/pool-state.json` (updated under a lock), so state
persists across reloads and restarts for the members that remain. In-flight sessions are
cleared when they end, when the runner exits, or once the runner process is gone (tracked
by PID and, on Linux, start time).

## Account concurrency and rate limits

- **Account limit.** At most `review.accountConcurrency` (`LEVERET_ACCOUNT_CONCURRENCY`,
  default `8`) sessions run at once on one account (a harness and account, or the host's
  login for that harness), across all its models, efforts, and concurrent reviews on the
  host. Every strategy skips a full member for one with room. When every usable member is
  full, the phase waits for a slot: the wait does not count against `runner.phaseMaxTime`,
  but it does count against `runner.timeout`, and the audit trace records one
  `account_slot_wait` event. Without a usable state file, the limit applies within each
  review.
- **Rate limits.** A session that hits a usage or rate limit, or a model without capacity,
  moves to another usable member of its pool. Without one, the phase releases its slot and
  waits: 30 seconds at first, doubled each time up to 5 minutes, and reset to 30 seconds
  once the session makes progress (a message, a successful tool call, or a submission).
  Claude Code, Codex, and Grok Build then resume the same session, keeping its work and
  the provider's prompt cache; Antigravity starts it again. A model that produces no
  output for 10 minutes with no tool running counts as having no capacity. Neither the
  wait nor the silence before a limit counts against `runner.phaseMaxTime`, and the phase
  keeps at least 15 minutes left after it (or its full `runner.phaseMaxTime` when
  shorter); both count against `runner.timeout`. Each wait is recorded as one
  `rate_limit_backoff` event in the audit trace.
- **Giving up on a limit.** A review's sessions give up on a limited model 30 minutes
  after any of them last made progress on it; after that, a session tries it once and
  gives up immediately if still limited. A phase waits at most 60 minutes in total. A long
  limit (exhausted quota or usage window) is not waited for. Grouping and fix suggestions
  never wait, since the review continues without them. In `lenses/v1`, the part of a
  session that gave up is reported as not checked (as for a session blocked by the
  cybersecurity filter) and the rest of the review is posted; in `single` and
  `specialized/v1`, or when every lens gives up, the review fails. To resume, the harness
  keeps its transcript in the run's private home until the container is removed; phases
  that share a container could read it.

## Accounts

An account entry names a harness login variable and where its value lives:

- `env`: an environment variable on the server.
- `file`: a regular file readable only by its owner (mode `0600`). The value replaces
  every login variable the host sets for that harness.
- `login` (Codex, Grok Build, Antigravity): a subscription login file. The member gets its
  own container with a private copy of the file, written back when it rotates (see
  [Logins](runner.md#logins)).

A member without an account uses the host's login for its harness. The configuration file
is refused if an account's environment variable is unset, its `file` is not mode `0600`,
or its `login` file is missing.

## Audit and isolation

- **Audit:** Each review records the configuration file's path and SHA-256 in its effective
  configuration. The run records each phase's pool (strategy and members, accounts by
  name) and, for each attempt and phase summary, the member that served it.
- **Host-owned only:** Routes and accounts come exclusively from `config.yml`; a reviewed
  repository's `.leveret.yml` cannot name or modify them.
