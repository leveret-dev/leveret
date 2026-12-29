# Leveret in local mode

Local mode runs Leveret without a GitHub App. One long-running server on your own
computer reads the repositories you name as one GitHub account, reviews their pull
requests with the AI subscription logged in on that computer, and publishes the reviews
as that account. It is for people whose AI plan is personal and cannot back a shared,
organization-wide reviewer (a Claude Team seat, for example): Leveret becomes their own
review companion rather than the organization's bot.

Everything else works as it does for the App: the same runner, containers, reviews,
incremental re-reviews, review cache, audit traces and
[operator dashboard](dashboard.md). Only the way work arrives and the
identity that publishes change.

## Contents

- [Getting started](#getting-started)
- [How it works](#how-it-works)
- [What starts a review](#what-starts-a-review)
- [Publishing](#publishing)
- [MCP endpoint for local agents](#mcp-endpoint-for-local-agents)
- [Limits](#limits)

## Getting started

1. Follow the App's [Getting started](app.md#getting-started) step 1: build Leveret and
   the container image, install the harnesses and the reviewer toolbelt, and log in to
   your harness. Skip the App steps (public URL, `/setup`, installing an App).
2. Choose the account. Either your own (`gh auth login`, or a token of yours), or a
   second account kept for Leveret (a "machine user") that you add as a collaborator
   on the repositories. Its token needs read access to contents and read/write access
   to pull requests and issues. With a fine-grained token, select **Contents: Read**,
   **Pull requests: Read and write** and **Issues: Read and write**.
3. Write the `local` section of the [server configuration file](configuration.md)
   (`$LEVERET_DATA/config.yml`, by default `~/.leveret-app/config.yml`):

   ```yaml
   schema: leveret.server-config/v1
   runner:
     command: node /path/to/leveret/dist/runner/runner.js
   local:
     # where the token lives; without this, `gh auth token`
     token: { env: LEVERET_GITHUB_TOKEN }   # or { file: /home/me/.config/leveret/token } (mode 0600)
     publish: comment                       # or draft
     poll: 60s
     # who may ask for a review with `@<login> review`; the account itself when unset
     commandsFrom: [my-login]
     repositories:
       - repo: acme/api                     # every push to an open pull request
       - repo: acme/web
         trigger: requested                 # only when a review is requested from the account
   review:
     harness: claude
   ```

4. Start the server:

   ```sh
   node dist/app/server.js
   ```

   It listens on `127.0.0.1` only, logs `mode: "local"` with the account it reads as,
   and reads each repository once a poll interval.

## How it works

```mermaid
flowchart TD
    GH["📄 Named GitHub repositories<br>(pushes, review requests, @login review,<br>unmarked replies)"]:::gh
    AGENT["💻 Local coding agent<br>(optional)"]:::tun
    LLM["🧠 Your AI provider"]:::store

    subgraph box["🏠 Your machine — leveret-app (local mode)"]
        direction TB
        POLL["🔄 Poller (every local.poll)<br>+ loopback MCP http://127.0.0.1:8090/mcp"]:::core
        CO["📦 Throwaway checkout +<br>evidence pack + guidance"]:::core
        RUN["🤖 leveret-runner<br>isolated Serena LSP + AI harness containers"]:::agent
        LEARN["🧠 Learn agent<br>unmarked replies → operator-learnings/"]:::store
        POLL --> CO --> RUN
        POLL --> LEARN --> RUN
    end

    GH -- "GitHub API poll<br>(your token / gh auth)" --> POLL
    AGENT -- "Streamable HTTP MCP<br>review_pull_request / review_status" --> POLL
    RUN -- "prompts + excerpts" --> LLM
    RUN -. "publish: comment or draft<br>with hidden leveret:own marker" .-> GH

    classDef gh fill:#6ea8fe,stroke:#3d6fd9,color:#111
    classDef tun fill:#ffc86b,stroke:#cc8f22,color:#111
    classDef core fill:#7ed6a2,stroke:#3d9e6a,color:#111
    classDef agent fill:#c9a0f5,stroke:#9059d1,color:#111
    classDef store fill:#9fd8e3,stroke:#4d9aab,color:#111
```

## What starts a review

- **A push** (`trigger: auto`, the default): a new pull request, or a new head on an
  open one, as the App's `opened` and `synchronize` events. Drafts wait until they are
  marked ready. A head that also has a review request from the account is reviewed
  once, as the request. The first read of a repository only records the pull requests already
  open: an App installed today does not review yesterday's pushes either.
- **A review request** (`trigger: requested`): a review requested from the account.
  GitHub drops the request once the account reviews; a new request asks again.
  A request still pending when Leveret starts is reviewed too.
- **A comment** `@<login> review`, `@<login> full review` or `@<login> resume`, where
  `<login>` is the account, written by a login in `commandsFrom` who can write to the
  repository. Without `commandsFrom`, only the account itself can ask, so a colleague
  cannot spend your personal subscription.
- **An agent on this machine**, through the MCP endpoint below.

The repository's own `.leveret.yml` and the server's `review.auto` switch apply as they
do for the App.

## Publishing

`publish: comment` (the default) publishes as the App does: an acknowledgement comment,
the review with inline findings and walkthrough, replies that verify fixes, and notices.
`publish: draft` leaves the review **pending**: only the account sees it, on the pull
request's *Files changed* tab, and can edit, delete or submit it. Nothing else is
posted. GitHub allows one pending review per person on a pull request: while your
pending review is open (Leveret's draft or one you started yourself), Leveret skips the
next review of that pull request before any model work, and says why in
`review_status` and the dashboard. Submit or delete it, then push, comment
`@<login> review` or call `review_pull_request`: a review request on a head already
requested once does not ask again. A pending review you start while a review runs
makes that review fail at publication; its result stays in the dashboard. Replies in a draft's threads reach Leveret only once
it is submitted.

Every body Leveret posts from the account starts with a hidden
`<!-- leveret:own -->` marker. On a person's account this is the only way Leveret can
tell its own findings and replies from the person's: its earlier findings are the
account's marked threads, and the person's unmarked replies are what they taught it.
Do not copy the marker into your own comments.

## MCP endpoint for local agents

The server serves an MCP endpoint (Streamable HTTP) at `http://127.0.0.1:<port>/mcp`,
port 8090 by default. Register it with your agent, for example:

```sh
claude mcp add --transport http leveret-local http://127.0.0.1:8090/mcp
```

Tools:

- `review_pull_request` (`repo`, `pr`, optional `full`): queues a review of the pull
  request's current head, published as configured. Only the configured repositories are
  accepted: add a repository with `trigger: requested` to review it only on demand.
- `review_status` (optional `repo`, `pr`): the server's reviews, newest first, with
  their status and, when they did not run, the reason.

The endpoint takes no token: it answers only on the loopback address, refuses any Host
header other than its own, and refuses requests that carry an `Origin` header, which
browsers send and MCP clients do not. Every process of every user on the computer can
reach it, so run local mode on a computer only you use.

## Limits

- Changes to `local.repositories` and `local.poll` apply at the next poll. Changes to
  the token or `publish` need a restart.
- Each poll makes three requests per repository, more for repositories with over 100
  open pull requests or new comments. A personal token allows 5,000 requests an hour,
  so a one-minute poll fits about 25 repositories. `poll` takes values from `10s` to `24h`.
- Repositories are listed one by one; there is no `owner/*`.
- Local mode keeps its job journal in `jobs/local-<port>`, apart from an App's, and has
  no blue/green handover: `scripts/handover-journal.sh` moves App journals only.
- A comment made in the same second as the newest comment of the previous read, but
  after that read, is missed.
