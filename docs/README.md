# Leveret Documentation

Start with the setup guide for the mode that fits how you want to run Leveret, then use
the reference guides for tuning, monitoring, and production operations.

## Deployment modes

- **[Local mode](local.md)** — Fastest way to try Leveret. Runs on your own machine as a
  single GitHub account (polling named repos, posting comments or pending draft reviews,
  plus a local MCP endpoint). No GitHub App, webhook, or public URL needed.
- **[GitHub App & shared relay](app.md)** — Autonomous reviews for teams and
  organizations: create your own self-hosted GitHub App via `/setup`, or connect to the
  shared `leveret-dev` App relay (`proxy.leveret-dev.io`), plus PR commands
  (`@<app> review`, `full review`, `resume`) and pipeline overview.
- **[Interactive (MCP)](interactive.md)** — Plug Leveret's `review`/`verify` prompts and
  memory tools (`context`, `remember`, `memory`, `learn`) directly into Claude Code or any
  MCP-capable client.

## Configuration & runner

- **[Server configuration](configuration.md)** — `config.yml` schema, live reload, model
  and effort caps, multi-account route pools (`failover`, `round-robin`, `load-balance`,
  `reset-aware`, `vendor-fallback-reset-aware`), account concurrency, and rate-limit
  backoff.
- **[Runner, toolbelt, sandboxing & logins](runner.md)** — Installing agent harnesses
  (`leveret-harness install`) and Serena language servers (`leveret-serena install`),
  runner CLI flags and environment variables, egress proxy (`--web off`), API keys and
  subscription logins, custom runner protocol, and Serena container isolation.

## Operations & observability

- **[Operator dashboard & Prometheus](dashboard.md)** — Live pipeline view, container
  transcripts, token/cost/weekly-quota tracking, review history, learnings editor, and
  `/metrics` scraping.
- **[Production operations](operations.md)** — Job journaling, graceful drain on restart,
  zero-downtime blue/green deploys, versioned review cache, and private audit traces
  (`leveret-audit`).

## Architecture & research

- **[DESIGN.md](../DESIGN.md)** — Architecture, threat model, three-grade filter, memory
  design, runner standardization, and validation benchmarks.
- **[docs/research/](research/)** — Research notes on review lenses, LSP bundling, and
  benchmark comparisons.
