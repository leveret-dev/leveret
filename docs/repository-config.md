# Repository Configuration Reference (`.leveret.yml`)

Each reviewed repository can optionally include a `.leveret.yml` file and a
`.leveret/memory.jsonl` file. Both are always read from the **trusted base commit** (or
default branch for relay routing and reply learning), never from a pull request's head
commit.

## Contents

- [`.leveret.yml` schema](#leveretyml-schema)
- [Field reference](#field-reference)
- [Trust boundaries](#trust-boundaries)
- [Repository memory (`.leveret/memory.jsonl`)](#repository-memory-leveretmemoryjsonl)
- [Pull request commands](#pull-request-commands)

## `.leveret.yml` schema

```yaml
# Optional: used only with the official leveret-dev zero-knowledge proxy App
relay:
  endpoint_jwe: "eyJ...compact-jwe"

review:
  enabled: true                 # false disables all reviews, commands, and reply learning
  auto: true                    # false disables automatic PR reviews; use @<app> review
  skipTitle: "^(chore|wip):"    # optional regex; matching PR titles skip automatic reviews
  web: off                      # optional: narrow web access to off for all agents
  webAgents:                    # optional: narrow web access per agent
    verifier: off               # also turns merge and probe off unless named explicitly
```

## Field reference

| Key | Type | Default | Behavior |
| --- | --- | --- | --- |
| `relay.endpoint_jwe` | string | unset | Compact JWE containing your encrypted webhook endpoint URL, generated at `https://proxy.leveret-dev.io/setup`. Read from the default branch by the official `leveret-dev` proxy App. |
| `review.enabled` | boolean | `true` | When `false`, Leveret stays completely silent on the repository: no automatic reviews, no `@<app> review` commands, no notices, and no reply learning. Overrides `review.auto`. |
| `review.auto` | boolean | `true` | When `false`, PR open/push events do not trigger automatic reviews. Leveret posts one notice on PR open explaining how to request a review with `@<app> review`. |
| `review.skipTitle` | string (regex) | unset | Regular expression tested against the PR title on automatic triggers. Matching PRs are skipped with a short notice; `@<app> review` overrides it. |
| `review.web` | `"off"` \| `"on"` | unset | Setting `off` disables web access (enforcing the egress allowlist proxy and disabling harness web tools) for every review agent. Can only narrow host policy — `on` never re-enables web access disabled on the host. Any other value fails the review. |
| `review.webAgents` | map of agent → `"off"` \| `"on"` | unset | Per-agent narrowing (valid names match `review.routes` in [Server configuration](configuration.md)). Setting `verifier: off` also turns `merge` and `probe` off unless named explicitly. Unknown agent names or invalid values fail the review. |

## Trust boundaries

A repository's `.leveret.yml` is strictly bounded so a pull request or repository cannot
weaken host security or redirect compute:

- **Trusted base only:** During a PR review, `.leveret.yml` is read from the PR's base
  commit, never the PR head.
- **Narrow-only web policy:** `.leveret.yml` can turn web access `off`, never `on`.
- **Host-owned controls:** Harnesses, models, effort levels, discovery modes, route pools,
  account credentials, container limits, cache settings, and audit trace policies are set
  exclusively in the host's [config.yml](configuration.md) and environment.

## Repository memory (`.leveret/memory.jsonl`)

Versioned review memory lives at `.leveret/memory.jsonl` (JSON Lines, one entry per line)
and is also read from the trusted base commit:

- **Graded fingerprints** (`remember` in [Interactive MCP](interactive.md)): suppress
  known `priced-noise` or `false-positive` classes by fingerprint or path glob with an
  auditable reason.
- **Conventions** (`learn` in [Interactive MCP](interactive.md) or via the
  [operator dashboard](dashboard.md#learnings-editor)): free-text maintainer rulings
  (with optional `area` — `status`, `environment`, `coding`, `testing`, `process`, or
  `design` — and optional path `scope` globs) that both suppress noise and raise findings
  when violated.
- **Host overrides & reply learnings:** Saving edits in the dashboard writes a host-owned
  override in `$LEVERET_DATA/operator-learnings`, and write-access replies on PR findings
  automatically distill into per-thread rules that merge with the active memory.

## Pull request commands

Users with **write**, **maintain**, or **admin** access on the repository can trigger
reviews by posting a comment containing only the mention and command (case and spacing
ignored):

| Command | Effect |
| --- | --- |
| `@<app> review` | Reviews the PR's current head (incrementally if a completed review exists). Works on open and merged PRs; overrides `review.auto: false` and `review.skipTitle`. |
| `@<app> full review` | Reviews the entire PR diff from scratch while still checking earlier threads. |
| `@<app> resume` | Same as `@<app> review`, also lifting an active-development pause. |

In [Local mode](local.md), replace `<app>` with the configured GitHub account login (gated
by `local.commandsFrom`).
