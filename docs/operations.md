# Production Operations

This guide covers graceful restarts, zero-downtime blue/green deploys, the review cache,
and private audit traces.

## Contents

- [Data directory layout](#data-directory-layout)
- [Restarts and deploys](#restarts-and-deploys)
- [Blue/green deploys](#bluegreen-deploys)
- [Review cache](#review-cache)
- [Private audit traces](#private-audit-traces)

## Data directory layout

By default `$LEVERET_DATA` is `~/.leveret-app`. Keep it private (mode `0700`), outside
every reviewed checkout, and short enough that Unix socket paths stay under 108 bytes:

```text
$LEVERET_DATA/
  config.yml                  # host-owned server configuration
  instances/<port>.sock       # per-instance Unix socket (dashboard & peer coordination)
  jobs/<port>/                # active/queued job journal (mode 0600)
  jobs/local-<port>/          # local-mode job journal (kept separate from App jobs)
  paused/                     # PRs paused during active development
  pool-state.json             # shared cooldowns, round-robin turns, in-flight slots & quotas
  cache/review-v1/            # versioned review cache
  cache/rulings/              # cached topic-organized learnings
  runs/YYYY/MM/DD/<run-id>/   # private checksummed audit traces & verified archives
  review-history/             # dashboard history (<instance>.jsonl + details & output)
  learn-feed.jsonl            # raw write-access PR replies awaiting distillation
  operator-learnings/         # dashboard overrides and per-thread learned rules
  dashboard-sign-out          # global session revocation timestamp
```

## Restarts and deploys

The server journals every accepted job in `$LEVERET_DATA/jobs/<port>/`, one file per job
(mode `0600`), written before the webhook is acknowledged and removed when the job ends.
If writing the journal fails, the webhook returns `500` so GitHub records it for manual
redelivery. Relayed jobs store their installation token (valid for 1 hour after issue).

- **Startup:** Every review container carries a `leveret.owner` label naming the process
  that started it and the boot ID. On startup, the server removes `leveret-*` containers
  whose owner is gone, then replays every job in its journal. On `SIGHUP`, it also picks
  up newly added journal entries (such as those handed over from a stopped blue/green
  peer). A job whose process crashes or is killed three times is dropped with a warning;
  unparseable entries are removed with a warning.
- **Shutdown:** On `SIGTERM`, the server stops starting new jobs and lets running ones
  finish while continuing to accept and journal incoming deliveries. Once running jobs
  end, it stops listening, drains in-flight HTTP requests, and exits. A second `SIGTERM`
  exits immediately.

Configure systemd so a drain can wait out a running review (`systemctl edit leveret`, then
`systemctl daemon-reload`):

```ini
[Service]
# SIGTERM to the server only: the default (control-group) also signals the runners, which stops their reviews
KillMode=mixed
# at least runner.timeout (default 3 hours) plus time to publish; systemd sends SIGKILL after it
TimeoutStopSec=190min
```

`systemctl restart leveret` then waits for running reviews to finish and replays any
deliveries journaled during the drain. A brief few-second gap remains while the old server
exits and the new one cleans containers; [Blue/green deploys](#bluegreen-deploys) close
that gap.

## Blue/green deploys

Two instances on ports `8090` and `8091` take turns: a deploy builds and starts the idle
instance, verifies it responds, switches the public endpoint to it, and drains the old
instance. No webhook is refused and no review waits for the deploy.

`scripts/deploy-blue-green.sh [git-ref]` (default `origin/main`, run as root) automates
this when using Tailscale Funnel. If the new instance fails to respond within ~1 minute,
the script stops it and leaves the live instance untouched. It refuses to rebuild a still-
draining instance or run concurrently (`/run/leveret-deploy.lock`). Changes to the harness
image (`container/`, `npm run container:build`) or `leveret-tools` volume must be rebuilt
manually first.

### Shared state between instances

Each instance runs from its own checkout (`/opt/leveret-<port>`) and its own temporary
directory (`/var/lib/leveret-tmp/<port>`, set as `TMPDIR` and cleared on start — kept on
disk rather than RAM-backed `/tmp`, outside `$LEVERET_DATA`, and short enough for 100-byte
socket paths). Both share `$LEVERET_DATA`:

- `config.yml` and App credentials are read-only for configured servers.
- The review cache uses atomic renames and immutable generations.
- Audit runs each have a unique run-ID directory.
- `learn-feed.jsonl` is append-only; `operator-learnings/` uses one file per thread;
  `paused/` uses one exclusively created file per paused PR; `pool-state.json` uses a lock
  file.
- Each instance owns `jobs/<port>/`. `scripts/handover-journal.sh` moves unfinished jobs
  from a stopped instance to its peer on `ExecStopPost` (then sends `SIGHUP` to the live
  peer) and claims a stopped peer's journal on `ExecStartPre`.
- Container ownership labels compare PIDs and boot IDs, so both instances must share a PID
  namespace (standard under one systemd).

### Systemd template unit

Omit `server.port` and `runner.command` from `config.yml`: each instance takes `PORT` from
the unit and `LEVERET_RUNNER` from `/etc/leveret/env.<port>` (for example
`LEVERET_RUNNER=node /opt/leveret-8091/dist/runner/runner.js`). Reload the live instance's
config with `systemctl kill --kill-whom=main --signal=SIGHUP leveret@<port>`.

One [operator dashboard](dashboard.md) monitors both instances simultaneously.

```ini
# /etc/systemd/system/leveret@.service
[Unit]
Description=Leveret GitHub App server (port %i)
# stops before Tailscale, so its handover still finds the live instance
After=network-online.target docker.service tailscaled.service
Wants=network-online.target
Requires=docker.service

[Service]
WorkingDirectory=/opt/leveret-%i
EnvironmentFile=/etc/leveret/env
EnvironmentFile=/etc/leveret/env.%i
Environment=PORT=%i
Environment=TMPDIR=/var/lib/leveret-tmp/%i
ExecStart=/usr/bin/node /opt/leveret-%i/dist/app/server.js
# a container that a killed server left may still write here: what it holds must not stop the start
ExecStartPre=/bin/sh -c 'rm -rf "$TMPDIR"; mkdir -p -m 700 "$TMPDIR"'
ExecStartPre=/bin/sh /opt/leveret-%i/scripts/handover-journal.sh %i start
ExecStopPost=-/bin/sh /opt/leveret-%i/scripts/handover-journal.sh %i stop
Restart=on-failure
RestartSec=5
KillMode=mixed
TimeoutStopSec=190min

[Install]
WantedBy=multi-user.target
```

### Migrating from `leveret.service`

1. Copy the checkout to both ports and build:
   `cp -a /opt/leveret /opt/leveret-8090 && cp -a /opt/leveret /opt/leveret-8091`, then in
   each run `git fetch origin && git checkout --detach origin/main && npm ci && npm run build`.
2. Move `LEVERET_RUNNER` from `/etc/leveret/env` into `/etc/leveret/env.8090` and
   `/etc/leveret/env.8091`.
3. Install `leveret@.service`, run `systemctl daemon-reload`, and start
   `systemctl enable --now leveret@8091`.
4. Once `curl -fsS http://127.0.0.1:8091/` succeeds, switch Funnel:
   `tailscale funnel --bg 8091`.
5. Stop the old service: `systemctl disable --now leveret`. Move any leftover
   `$LEVERET_DATA/jobs/*.json` into `jobs/8091/` and send `SIGHUP` to `leveret@8091`.
   Remove any pre-label leftover containers (`docker ps -a --filter name=^leveret-`).

## Review cache

The App enables the host-owned, versioned review cache by default at
`$LEVERET_DATA/cache/review-v1`. `LEVERET_DATA` must be a private directory outside every
reviewed checkout (Leveret rejects overlapping paths and symlink traversal). Set
`LEVERET_CACHE=0` for a cold run (the App's own completed reviews on the PR still narrow
incremental reviews). Frozen replay (`npm run bench:replay`) uses the same cache by
default and supports `--cache-root PATH` and `--no-cache`.

- Entries are partitioned by canonical repository and PR, keyed by exact base/head plus
  source, profile, tool, prompt/policy, trusted-base, guidance, knowledge, and dependency
  identities.
- Cache files are data, never model instructions. Writes use immutable checksummed
  generations and atomic pointers; corrupt entries are recorded as `corrupt-recovered` and
  recomputed.
- Bounded to 512 MiB total and 32 MiB per artifact by default.
- Last-completed head advances only after successful review and audit finalization.
  Unchanged persisting findings are retained in cache/audit without republishing; new,
  moved, materially changed, and reopened findings remain publishable.

## Private audit traces

Autonomous reviews capture a private, owner-controlled audit trace by default under
`$LEVERET_DATA/runs` (never inside the reviewed checkout):

```text
runs/YYYY/MM/DD/<run-id>/
  manifest.json
  app.ndjson
  runner.ndjson
  operational.ndjson
  sessions/<phase>-attempt-<n>.jsonl
  blobs/sha256/<digest>
  checksums.sha256
```

- Runs stay `<run-id>.partial` until final checksums validate, so crashes leave inspectable
  evidence. Directories are mode `0700`; files and verified archives are mode `0600`.
- Captures per-attempt harness event streams, exact turn prompts and hashes, per-tool
  metrics, token usage (input, cached input, cache write, output, reasoning), App and
  publication events, and subprocess metadata/output. Large payloads are deduplicated as
  SHA-256 blobs.
- Credentials, authorization headers, private keys, known token formats, and secret-bearing
  arguments are redacted before persistence. Environment values are never captured (names
  only). Raw trace content never enters default stdout.

### Trace settings (host environment only)

Repository and PR-head configuration cannot change these settings:

| Setting | Default | Purpose |
| --- | --- | --- |
| `LEVERET_TRACE_ENABLED` | `true` | Enable or explicitly disable capture. |
| `LEVERET_TRACE_ROOT` | `$LEVERET_DATA/runs` | Canonical private trace root. |
| `LEVERET_TRACE_POLICY` | all `full`, operational `metadata` | JSON map of stable categories to `full`, `metadata`, `hash`, or `off`. |
| `LEVERET_TRACE_SINKS` | `private,operational,archive` | Route capture to private store, metadata logs, verified archive, and/or `export`. |
| `LEVERET_TRACE_CATEGORY_SINKS` | unset | JSON map overriding sinks per category; differing transcript sinks disable unfiltered session JSONL. |
| `LEVERET_TRACE_CATEGORY_RETENTION_DAYS` | unset | JSON map setting finite retention per category (cannot use immutable archive/export sinks). |
| `LEVERET_TRACE_FAILURE` | `fail` | `fail` aborts rather than silently losing evidence; `continue` emits a structured gap. |
| `LEVERET_TRACE_ARCHIVE_CODEC` | `auto` | `zstd`, `gzip`, or `auto` (`.tar.zst` when `zstd` exists, else `.tar.gz`). |
| `LEVERET_TRACE_COMPRESSION_LEVEL` | `6` | Archive compression level. |
| `LEVERET_TRACE_KEEP_UNPACKED` | `true` | Retain verified run directory after archiving. |
| `LEVERET_TRACE_ARCHIVE_INCOMPLETE` | `true` | Archive failed and incomplete finalized runs. |
| `LEVERET_TRACE_RETENTION_DAYS` | `0` | Archive age limit (`0` disables). |
| `LEVERET_TRACE_RETENTION_COUNT` | `0` | Archive count limit (`0` disables). |
| `LEVERET_TRACE_RETENTION_BYTES` | `0` | Archive byte limit (`0` disables). |
| `LEVERET_TRACE_MIN_FREE_BYTES` | `0` | Refuse capture below this free-space floor. |
| `LEVERET_TRACE_BLOB_BYTES` | `65536` | Content-address payloads at or above this size. |

Stable categories: `app`, `repository`, `prompts`, `assistant`, `tools`, `subprocess`,
`provider`, `lifecycle`, `operational`, and `result`.

The manifest's capability ledger records Serena identity, tool-schema and source hashes,
and a harness-keyed visibility matrix distinguishing captured, owner-disabled,
provider-unavailable (such as hidden chain-of-thought or vendor system prompts),
security-redacted, and incomplete surfaces.

Every finalized archive is verified before its path, SHA-256, media type, and size are
emitted on structured stdout. Use host/storage encryption for raw traces. Uninstalling
Leveret never removes the trace root.

### Inspecting traces

Inspect any run offline without the repository or provider:

```sh
npx leveret-audit list "$LEVERET_DATA/runs"
npx leveret-audit validate "$LEVERET_DATA/runs/YYYY/MM/DD/RUN_ID"
npx leveret-audit summary "$LEVERET_DATA/runs/YYYY/MM/DD/RUN_ID"
npx leveret-audit extract "$LEVERET_DATA/runs/YYYY/MM/DD/RUN_ID" review
npx leveret-audit extract "$LEVERET_DATA/runs/YYYY/MM/DD/RUN_ID" TOOL_CALL_OR_BLOB_ID
```

### Custom runner trace protocol

A custom runner opts into full tracing by appending schema-`1` JSON lines to
`$LEVERET_TRACE_DIR/runner.ndjson` carrying `run_id`, `producer: "runner"`, `sequence`,
ISO `wall_time`, monotonic milliseconds, `category`, `event`, `completeness`,
`content_policy`, and `payload` / `payload_ref` / hash+size `metadata` (plus phase,
attempt, session, turn, tool-call, and evidence IDs where applicable), and optionally
writing `runner-capabilities.json`. Malformed lines mark the trace incomplete rather than
being silently dropped.
