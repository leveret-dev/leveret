# Operator Dashboard & Metrics

The operator dashboard (`leveret-dashboard`, `dist/dashboard/server.js`) runs as a
separate service so it can restart or update without interrupting active reviews.

## Contents

- [Setup and authentication](#setup-and-authentication)
- [Running with systemd](#running-with-systemd)
- [Active and completed reviews](#active-and-completed-reviews)
- [Pipeline details and transcripts](#pipeline-details-and-transcripts)
- [Usage and cost](#usage-and-cost)
- [Review history and learnings editor](#review-history-and-learnings-editor)
- [HTTP endpoints reference](#http-endpoints-reference)
- [Prometheus](#prometheus)

## Setup and authentication

Environment variables:

- `LEVERET_DASHBOARD_TOKEN`: a random token of at least 32 characters (required).
- `LEVERET_DASHBOARD_PORT`: loopback listen port (default `9090`).
- `LEVERET_DATA`: the App server's data directory (default `~/.leveret-app`).
- `LEVERET_CONFIG`: the server configuration file (default `$LEVERET_DATA/config.yml`).
  The dashboard reads only the `dashboard` section and needs none of the App's account
  secrets.

Open `http://127.0.0.1:9090`. For remote access, connect over an SSH tunnel or an
authenticated HTTPS reverse proxy.

- **Sessions:** Signing in sets a `__Host-leveret_session` cookie
  (`HttpOnly; Secure; SameSite=Strict; Path=/`) carrying its issue time and a MAC keyed by
  the token (never the token itself). Rotating `LEVERET_DASHBOARD_TOKEN` invalidates all
  sessions.
- **Session lifetime:** 7 days of inactivity by default (renewed on each use), configurable
  via `dashboard.sessionDays` in `config.yml` (read at dashboard startup). State-changing
  requests authenticated by cookie also require the `x-leveret-session` header.
- **Sign-out:** Signing out invalidates every session issued up to that moment across all
  browsers and persists the cutoff in `$LEVERET_DATA/dashboard-sign-out`.
- **Secure origin:** The cookie requires HTTPS, or plain HTTP on `127.0.0.1` / `localhost`
  in browsers that treat loopback as secure (Chrome and Firefox).
- **Instance sockets:** Each App server exposes its reviews on a Unix socket at
  `$LEVERET_DATA/instances/<port>.sock` (mode `0600`). The dashboard reads all live
  sockets so it shows every instance (including draining blue/green peers) and routes
  cancel/retry actions to the owning instance. Keep `$LEVERET_DATA` short enough that the
  socket path stays under 108 bytes, and run the dashboard as the user that owns
  `$LEVERET_DATA`.

## Running with systemd

```ini
# /etc/systemd/system/leveret-dashboard.service
[Unit]
Description=Leveret operator dashboard

[Service]
WorkingDirectory=/opt/leveret-dashboard
# LEVERET_DATA (if set for the servers), LEVERET_DASHBOARD_TOKEN, LEVERET_METRICS_TOKEN
EnvironmentFile=/etc/leveret/dashboard.env
ExecStart=/usr/bin/node /opt/leveret-dashboard/dist/dashboard/server.js
Restart=on-failure

[Install]
WantedBy=multi-user.target
```

Run the dashboard from its own checkout (`/opt/leveret-dashboard`). To update it: pull the
new version, run `npm ci && npm run build`, and `systemctl restart leveret-dashboard`.

> **Upgrading from an older App server:** The App server no longer embeds a dashboard.
> Remove `server.dashboardPort` from `config.yml` (the server refuses to start with it)
> and move `LEVERET_DASHBOARD_TOKEN` and `LEVERET_METRICS_TOKEN` to the dashboard's
> environment.

## Active and completed reviews

The dashboard lists active reviews and each instance's completed reviews (from review
history, 30 days by default, or the last 100 in memory without history). Each row shows
the repository, pull request, trigger, elapsed time, and active phases and containers.

- **Cancel:** Interrupts running commands and waits for container cleanup. Unavailable
  once publication starts.
- **Retry:** Fetches the PR's current head and queues a review like `@<app> review`
  (incrementally when an earlier completed review exists; retried `full review` stays
  full). Retrying a PR currently under review queues behind it. Relayed reviews retry on
  the installation token their delivery brought and become unretryable once that token
  expires or the PR closes without merging. A retry on a draining instance waits in that
  instance's journal until handover moves it to the live instance.

## Pipeline details and transcripts

`GET /api/reviews/<review ID>` (operator token only) returns a review's pipeline and
containers (`ReviewDetails` in `src/app/review-details.ts`, samples in
`test/fixtures/review-details*.json`).

- **Pipeline stages:** Listed in order — prepare, analysis, runner stages for the
  discovery mode (lens selection, lenses, code identity, grouping by cause, truth check,
  reachability gate, verifier, suggested fixes; or review and verifier), and posting. Each
  stage records its state (`pending`, `running`, `done`, `failed`, `skipped`), timing,
  usage, counts in/out, a short note (truncated to 300 chars, rendered as plain text), and
  per-step details (session route, containers, and item-by-item verdicts/outcomes).
- **Containers:** Role (`harness`, `egress proxy`, `code intelligence`), harness, image,
  state, exit code, health, timestamps, steps/stages served, and route. Inspected with a
  single `docker inspect` call; the App never reads container environment variables,
  mounts, or logins.
- **Live transcripts:** Each container shows the last 300 lines (up to 256 KiB). Structured
  harness output (JSON events from Claude Code/Codex/Grok, ACP messages from Antigravity)
  is parsed into messages, reasoning summaries, tool calls, results, and subagent counts;
  other lines stay plain text. All output is treated as untrusted and rendered as text
  only.
- **Output storage and full-entry reads:** Harness output is written to
  `operator-output/<container>.<harness>.log` (mode `0600`, rotated at 4 MiB). Truncated
  entries carry a `ref` readable via
  `GET /api/reviews/<review ID>/entries/<container>/<ref>` (up to 262,144 characters,
  surviving rotation and history copies).
- **Session records:** `operator-output/session.<step>.<n>.json` (mode `0600`) records
  each session's route, initial turn prompt, placed instruction/settings files,
  `leveret_submit_phase` JSON Schema, and accepted submission (bounded to fit under 4 MiB).
  Readable via `GET /api/reviews/<review ID>/sessions/<step>`. These files hold
  reviewed-checkout content, never reach stdout or logs, and are governed by `history.days`
  (independent of `LEVERET_TRACE_POLICY`).

## Usage and cost

Each session step records token usage per model: uncached input, cache read, cache write,
and output (including reasoning when reported), plus context window, peak context,
compactions, and weekly quota share where supported:

| Harness | Context window | Peak context | Compactions | Weekly quota |
| --- | --- | --- | --- | --- |
| Claude Code | Yes | Yes | Yes | Subscription logins |
| Codex | No | No | No | No |
| Grok Build | No | No | No | No |
| Antigravity | When ACP `usage_update` is sent | When ACP `usage_update` is sent | No | No |

Unreported fields are never shown as zero; sessions that exit without reporting tokens
show tokens, context tier, and cost as not reported and are counted separately in totals.

Costs are estimated locally from the shipped price table (`src/app/prices.ts`, with
`PRICES_AS_OF`), overridden per model by `prices` in `config.yml`. Prices are never
fetched over the network, and usage is never sent anywhere. Cost estimates are computed on
load, so updating `prices` also updates finished reviews.

- **Context tier:** Models with `longContext` pricing use standard rates when peak context
  (or context window / total prompt tokens when peak is unreported) is at or below
  `above`; otherwise a low–high range is shown.
- **Cache writes:** Priced at the provider's longer-lived write tier when two exist
  (Claude 1-hour, OpenAI 30-minute); API-key Claude sessions using 5-minute cache writes
  therefore estimate high.
- **Unpriced models:** Models missing from the price table (such as `harness default (...)`)
  show tokens and `unpriced`, and totals list the unpriced model names.
- **Weekly quota:** Accounts reporting weekly quota show the change in percentage points
  (`pp`) from lowest starting share to highest ending share (for example
  `1.2 pp (62.1% → 63.3%)`), handling week resets cleanly. Concurrent use of the same
  account during the review is reflected in the delta.

## Review history and learnings editor

### Review history

Finished reviews survive restarts and blue/green handovers under
`$LEVERET_DATA/review-history` (directories `0700`, files `0600`):

- `<instance>.jsonl`: append-only per-instance index (each instance writes only its own
  file and reads all instances' files).
- `<review ID>/details.json`: pipeline and container snapshot.
- `<review ID>/output/`: harness output logs (capped at 4 MiB per file, 64 MiB per review)
  and session records.

History is retained for `history.days` (default `30`) and pruned on startup.

### Learnings editor

The dashboard's learnings editor displays `.leveret/memory.jsonl` from the last trusted
base observed for a repository. Saving valid JSONL writes a host-owned override in
`$LEVERET_DATA/operator-learnings` that future reviews use instead of the versioned file.

- Rules learned from PR replies are stored separately (one file per thread) and merged
  with whichever base file is active; editing or deleting only those creates no override.
- Each review snapshots learnings once at start.
- Stale editors must reload before saving. Versioned files larger than 128 KiB must be
  edited in the repository.
- Update the dashboard before the App server when schema fields are added: an older
  dashboard refuses to save unknown fields.

## HTTP endpoints reference

All `/api/*` endpoints require operator authentication (`LEVERET_DASHBOARD_TOKEN` bearer
header or `__Host-leveret_session` cookie; cookie-authenticated writes also require the
`x-leveret-session` header). `/metrics` accepts `LEVERET_METRICS_TOKEN`.

| Endpoint | Method | Purpose |
| --- | --- | --- |
| `/` | `GET` | Operator dashboard UI. |
| `/api/session` | `POST` / `DELETE` | Exchange token for an `HttpOnly` session cookie / sign out all active sessions. |
| `/api/activity` | `GET` | Active and recent reviews across all live instances. |
| `/api/reviews/<id>` | `GET` | Pipeline stages, steps, usage, costs, and containers for one review (`ReviewDetails`). |
| `/api/reviews/<id>/cancel` | `POST` | Interrupt a running review before publication starts. |
| `/api/reviews/<id>/retry` | `POST` | Queue a retry of the PR's current head. |
| `/api/reviews/<id>/entries/<container>/<ref>` | `GET` | Read full text (up to 256 KiB) of a truncated transcript entry. |
| `/api/reviews/<id>/sessions/<step>` | `GET` | Read recorded session inputs, prompt, schema, and submission for a step. |
| `/api/learnings/<owner>/<repo>` | `GET` / `PUT` | Read or update a repository's learnings (creates host override on edit). |
| `/metrics` | `GET` | Prometheus metrics across all instances (labeled by `server` port). |

## Prometheus

Scrape `/metrics` on the dashboard port. Every sample is labeled with `server` (the
instance port); use `sum without (server)` for host totals. Set a separate
`LEVERET_METRICS_TOKEN` for read-only scraper access.

Exposed metrics include active reviews, phases, and containers; completed reviews by
outcome; and accumulated review duration.

```yaml
scrape_configs:
  - job_name: leveret
    static_configs:
      - targets: ["127.0.0.1:9090"]
    authorization:
      type: Bearer
      credentials_file: /etc/prometheus/leveret-metrics-token
```
