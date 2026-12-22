# Leveret as a GitHub App

Autonomous reviews: install once, every pull request gets reviewed. Start with
[Getting started](#getting-started); the [How it works](#how-it-works) section
explains the moving parts and has the diagram.

## Getting started

Prerequisites: Node 22.19+, git, the [reviewer toolbelt](../README.md#the-reviewer-toolbelt),
Docker or Podman, and a login for one of the supported agent harnesses: Claude Code,
Codex, Grok Build or Antigravity.

**1. Build** Leveret and the harness container image, then install the harnesses:

```sh
git clone https://github.com/leveret-dev/leveret && cd leveret
npm install && npm run build
npm run container:build
npx leveret-harness install            # or name some: claude codex grok antigravity
```

The image contains no harness CLI. `leveret-harness install` runs each vendor's
official installer, at its latest version, in a container whose home is a volume of
its own (`leveret-harness-home-<harness>`) and nothing else, so one vendor's installer
cannot touch another harness's files. A separate container without network access then
copies the CLI's own files (its binaries and the runtime it unpacks, never its
settings, logins or caches), once per version, into a folder `<harness>-<version>` of
the volume `leveret-harness-cli`. Running it again updates each harness with its own
update command (`claude update`, `codex update`, `grok update`, `agy update`). A review
picks each harness's latest version once, at its start, and mounts that folder's paths
read-only (volume subpaths: Docker 26 or later, or a Podman that supports them) at
their places in the fresh per-run home, so reviews never share a home, the harness can
neither change its CLI nor put a command on `PATH`, and an update never changes the
version a running review uses. The version's name and the SHA-256 of its files are
part of the reviewer identity. Deleting a `leveret-harness-home-<harness>` volume
resets that harness: the next install starts from its installer again. The three
newest versions of each harness are kept. Deleting the `leveret-harness-cli` volume
resets the store.

Log in once with the harness's own command on the host (for example `codex login`),
or set its API key in the server's environment. See [Logins](#logins) for what the
runner reads; headless reviews never launch a login UI.

Install Serena and its language servers into the `leveret-tools`
volume. This is the only step that downloads; every review mounts the volume
read-only, so no review downloads a server again:

```sh
leveret-serena install            # every default server
leveret-serena install go rust    # or only these Serena language-server ids
```

Before staging anything, the command prints each server it will download: the
actual server, its version, how it is obtained and its license (for example
`php: Intelephense 1.14.4 (npm package; license: ...)`). Servers whose terms do not
allow Leveret to redistribute them, such as Intelephense, are downloaded onto your
host under your own rights; Leveret never ships them. The install uses Serena
2.1.0, and the official installers of the toolchains some servers need: Go with
gopls, rustup with rust-analyzer, a Temurin JDK 21, .NET 10, Deno and Lean (elan).
Servers that Serena runs from PyPI get a venv of their own on the volume.
Leveret runs no static-analysis engines or dependency scanners; an install
removes the engines earlier versions put on the volume.

The volume keeps only what the current versions use. Each install clears uv's
download cache and reinstalls .NET and Lean's elan from empty, since their
installers keep every release side by side; the new copy replaces the old one only
once it installed. When the pinned Serena version changes, the install drops
the language servers the old version downloaded and stages again every server
an earlier install verified.

Each server is then proven to work the way a review runs it: in a container with no
network and the volume read-only, it must index a small fixture project. Only
servers that pass enter the manifest reviews read. The others (R, Terraform and a few
more whose server fails to start offline) are listed with the reason. Servers whose
toolchain Leveret does not install (Ruby, Swift, Haskell, OCaml, Elixir, Perl, Elm
and similar) are optional: they are tried only when named. Running the command again for some ids keeps
the servers verified earlier. Run one install at a time, while no review runs: an
install reinstalls toolchains in place and rewrites the manifest. Optional servers (alternative backends such as
`python_ty`, and servers that need something only you have, such as a running
Godot editor or a MATLAB license) are installed only when named.

The review agents' own containers mount the volume too, read-only at `/lsp`, for
analysis that runs none of the reviewed project's code, such as `go vet`.
Their standing instructions forbid running the project's tests, builds or scripts,
since that code would run beside the harness's credentials; running tests in a
separate credential-free container is tracked in
[#155](https://github.com/leveret-dev/leveret/issues/155). Besides the image's
Node.js, git, ripgrep and curl, their `PATH` holds every toolchain the install put
there: `python3` (uv's managed Python 3.13, which the install links beside `uv`),
`uv`, Go, Rust (cargo), Java 21, .NET, Deno and Lean, with their environment
(`JAVA_HOME`, `GOROOT` and the like) from the same catalog Serena uses. Agents
cannot write to the volume: virtual environments, caches and anything else they
install go under their per-run home or `/tmp`. With web access off, the Go and
cargo offline switches stay set and package registries are out of reach. A review records which toolchains its
containers had in its sandbox identity (`sandbox.toolchains`), and the agents'
standing instructions name them. Without the volume, or with a toolchain whose
install failed, the containers start without it.

The review agents' search tools (`leveret_grep`, `leveret_find`) run ripgrep on the
Leveret host itself, so the host needs `git` and `rg` on its `PATH`. The server checks
both at startup and logs `host commands missing` when one is absent; each review then
records the gap (`capabilities.host_commands_missing`) and lists it under **Run
environment** in its summary, and a search call fails with a message naming the
missing binary.

By default autonomous reviews set `LEVERET_REQUIRE_INDEXES=1` and fail before
model work unless Serena starts and successfully queries one representative
source file for every detected installed language.

Set `LEVERET_REQUIRE_INDEXES=0` only for an explicitly degraded run.

**2. Make the machine reachable for webhooks** (pick one):

Tailscale (recommended — stable URL, nothing else to run):

```sh
tailscale funnel --bg 8090
```

smee.io (quick test — needs the relay running):

```sh
npx -y smee-client -u https://smee.io/YOUR_CHANNEL -t http://127.0.0.1:8090/
```

cloudflared:

```sh
cloudflared tunnel --url http://127.0.0.1:8090
```

**3. Start the server** with the public URL from step 2:

```sh
LEVERET_PUBLIC_URL=https://YOUR-PUBLIC-URL \
LEVERET_RUNNER="node $PWD/dist/runner/runner.js" \
node dist/app/server.js
```

**4. Create your App:** open `https://YOUR-PUBLIC-URL/setup` in a browser (tunnels
proxy the whole server, setup page included). Only with smee — which relays
webhooks, nothing else — browse the server directly instead:
`http://SERVER-ADDRESS:8090/setup`, where SERVER-ADDRESS is `127.0.0.1` on the
machine itself or its LAN/VPN address from elsewhere. (Add `?org=NAME` to the setup
URL for an organization-owned App — it also pre-fills the name.)

The page asks for your account or organization handle, because GitHub App names are
unique across all of GitHub: only one App anywhere can be called plain `Leveret`.
Leading with the word is what keeps the branding — `Leveret acme` posts its reviews
as `leveret-acme[bot]`. Click **Create the App on GitHub** and confirm (GitHub's own
screen lets you edit the name once more).

Back on the server, the confirmation page has the last two steps: upload the Leveret
logo as the App's avatar — GitHub App manifests carry no avatar field, so this one is
manual, and it is the logo that appears beside every review comment — and install the
App on your repositories.

**5. Open a pull request.** Done — the review arrives as inline comments plus a
walkthrough summary.

### Shared Leveret App relay

The shared App, [Leveret](https://github.com/apps/leveret-dev) (it posts as `leveret-dev[bot]`), sends GitHub webhooks to `https://proxy.leveret-dev.io/hook`; the
proxy forwards a signed delivery and a repository-scoped installation token to
your box. Your endpoint remains encrypted in the repository.

Generate the repository configuration at `https://proxy.leveret-dev.io/setup` and
commit the downloaded `.leveret.yml` to the default branch:

```yaml
relay:
  endpoint_jwe: "eyJ...compact-jwe"
```

Start the box without local GitHub App credentials. `LEVERET_SERVES` is the final
destination-side authority and accepts comma-separated repository globs:

```sh
LEVERET_SERVES='your-owner/*' \
LEVERET_RELAY_SIGNING_KEYS='{"sig-2026-08-23":{"crv":"Ed25519","x":"0O-SD4D0p7MSoKL3njPV4rvkJXDM9DAKC7sKPXlwGnc","kty":"OKP"}}' \
LEVERET_RELAY_BOT_LOGIN='leveret-dev[bot]' \
LEVERET_RUNNER="node $PWD/dist/runner/runner.js" \
node dist/app/server.js
```

The shared App was called `leveret-ai` before. A box set up then may still carry
`LEVERET_RELAY_BOT_LOGIN='leveret-ai[bot]'`, which overrides the default. Change it to
`leveret-dev[bot]` (or remove it) and restart the box. Until then, the box ignores
`@leveret-dev review` and does not recognise the App's earlier reviews.

The box answers `/.well-known/leveret?repo=…&iid=…` only for served repositories.
For deliveries it verifies the proxy key, five-minute timestamp window, raw body,
repository, installation, event, GitHub delivery ID, and sealed-configuration hash
before using the bearer token. Raw webhook bodies are never persisted; a job's token is
kept only in its private journal entry (mode 0600) until the job ends, so a restart or
handover can resume it (`$LEVERET_DATA/jobs/<port>/`, below).

Keep the signing-key JSON host-owned. When the proxy announces a rotating key,
install the new public key before its `kid` becomes current; retain old keys only
for the published overlap window.

Optional runner tuning goes in the [server configuration file](#server-configuration-file):

```yaml
review: { harness: codex, model: gpt-6.2-sol, effort: high }
```

### Manual reviews

Pull request events start automatic reviews only when both the server and the
repository allow them. Both default to on. To review only on request, set this
in the [server configuration file](#server-configuration-file) for every
repository served by that instance, or in `.leveret.yml` for one repository:

```yaml
review:
  auto: false
```

The server setting applies on the next pull request event without a restart.
With automatic reviews off server-wide, Leveret ignores automatic review events
before cloning the repository. Leveret reads the repository setting from the pull
request's base commit. With automatic reviews off for the repository only, Leveret
posts one comment when a pull request opens explaining how to request a review.

To ask for a review, comment exactly `@<app> review` on the pull request, where
`<app>` is the App that serves the repository (`@leveret-dev review` for the shared
App, `@leveret-<your-handle> review` for your own). The comment must be the mention
and the word `review` alone. Leveret answers only users with write, maintain or admin
access to the repository; comments from bots and anyone else, and comments on issues,
are ignored. It reacts with 👀 to the comment and reviews the pull request's current
head as a normal review job, with the usual incremental rules. A merged pull request
can be reviewed this way too; one closed without merging cannot. The command works
whether `auto` is on or off, and it overrides `review.skipTitle`.

To review the whole pull request again, comment `@<app> full review` instead (as with
`review`, case and spacing do not matter).
The same people may ask, it waits for the same quiet period and gets the same 👀
reaction, but it ignores the last completed review: the agents get the whole change,
not only what changed since then. Leveret still reads its earlier review threads, so
it judges its earlier findings again and does not post them twice. The summary says
`full re-review, as requested`.

`@<app> resume` is the same command as `@<app> review`, named for lifting a pause (below).

`review.enabled: false` always wins: Leveret neither reviews nor posts anything, not
even for the command.

#### One review of a pull request at a time

Leveret never runs two reviews of the same pull request, on one instance or across a
blue/green pair. A review counts as running from the moment it has waited out its quiet
period (below) until it has published; requests that are still waiting are merged by the
quiet period as before. Each instance keeps its running reviews in memory and asks its peer,
through the peer's instance socket (`$LEVERET_DATA/instances/<port>.sock`), whether it reviews
the pull request; a peer that does not answer counts as reviewing it. On the first deploy of
this version, the old instance does not ask the new one, so a request still in its quiet period
there can start beside a review on the new one. A request that arrives, or finishes waiting,
while a review of its pull request runs does not start:

- **An automatic one** (a push, a reopened or ready-for-review pull request) means the pull
  request is in active development. Leveret pauses its follow-up reviews and posts one
  comment saying so, which names `@<app> resume` and `@<app> review`. While paused, automatic
  requests are skipped without a comment; the dashboard lists each as skipped, with the
  reason. The running review still finishes and publishes. A redelivery of the head under
  review does not pause.
- **A manual one** (`@<app> review`, `@<app> full review`, `@<app> resume`, or a dashboard
  retry) waits, without a quiet period, and the pull request gets one comment: "A review is already underway. A
  new review is queued and will be picked up when the current one finishes, if any changes
  are detected." Requests made while one waits join it, a `full review` among them
  winning; the dashboard lists them as skipped. When the running review ends, the waiting
  one reads the pull request again and reviews its newest head, incrementally from that
  review: a head it left unchanged gets the usual "nothing new" comment, not a second
  review. A `full review` stays full unless the review it waited for succeeded on that same
  head. The waiting request stays in the journal, so a restart runs it again; a relayed one
  waits on the token its delivery brought, so after that token's hour it ends as skipped.

Any manual review lifts the pause when it starts. The pause is a file,
`$LEVERET_DATA/paused/<sha256 of the repository>-<number>`, so a restart or a handover keeps
it. Closing or merging the pull request removes it.

The command needs the `issue_comment` webhook event, which GitHub only offers to an
App with the **Issues** permission; the 👀 reaction needs it at **Read & write**. An
App created by `/setup` asks for both. For an existing App, open its **Permissions &
events** settings, set **Repository permissions → Issues** to **Read & write**, tick
**Subscribe to events → Issue comment**, and save; each installation's owner then has
to accept the new permissions before the command works there.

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
            RA["🐇 Review agent<br>five lenses"]:::agent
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

The pieces, top to bottom:

- **Webhook receiver.** GitHub sends every PR event to your public URL; the tunnel
  forwards it to the local server, which verifies the HMAC signature (the webhook
  secret from setup) and acknowledges immediately. Only three event types are
  subscribed: pull requests, replies on review comments, and issue comments (for the
  [review command](#manual-reviews)).
- **Checkout, evidence.** The server clones the PR head into a temp directory and
  builds the evidence pack (file dispositions, project and workflow facts) and the
  guidance rules' leads from it. No static-analysis engine runs.
- **The runner.** `leveret-runner` drives an official agent harness (Claude Code,
  Codex, Grok Build or Antigravity) in a container of its own, and defaults to the
  production `single`
  discovery phase (five lenses and cross-file blast radius). The opt-in
  `specialized/v1` mode runs exactly three packaged discovery legs. The opt-in
  `lenses/v1` mode runs the review lenses of the lens research (one file each under
  `agents/lenses/`: twelve lenses, most of them from the research, some merged to
  save sessions). A selection session (`select` pool) first chooses
  the lenses: it errs toward running, so a lens it leaves out or skips without a reason
  runs, `claims-vs-code` and `project-rules` always run, `test-honesty` and `test-soundness`
  run when a test changed, `security` runs whenever a changed file is not surely docs, an
  asset, or generated or vendored output (agent instruction files such as `AGENTS.md` and
  anything under `.github/` or `.claude/` never count as docs), or when the change touches
  the Git or Linguist attributes, and a failed selection runs every lens. Before it,
  the runner reads the attributes (`linguist-generated`, `linguist-vendored`,
  `linguist-documentation`, `binary`, `diff`) of every changed path at base and at head, plus
  a few of Linguist's path rules (lockfiles, `vendor/`, `node_modules/`, `dist/`, minified
  files, protobuf output) where no attribute decides: a file is generated, vendored or binary only when base and head
  both mark it, so a pull request cannot take its own code out of review. Generated and
  vendored files are reading material for every lens, not review targets; binary assets are
  dropped. Every attribute the change adds or removes, and every changed `.gitattributes` or
  `.github/linguist.yml`, is listed for the lenses as suspicious, and the selection record in
  the audit trace keeps each file's label, the attribute differences and each lens's
  decision with its reason. Each chosen lens then
  runs in a session of its own. Without a `select` pool, selection runs on the default
  harness's small model (Claude Code: `haiku` at `medium`, Codex: `gpt-6-luna` at `high`); a harness with no known small model
  needs that pool. Each lens and the selection run in a container of
  their own that the runner removes when the step is done. Every chosen lens starts at
  once: no per-review cap holds them back, only the [account limit](#server-configuration-file)
  shared with every other review on the host (`review.accountConcurrency`), and a lens's
  container starts only once its session holds an account slot (it stays, idle, while its
  lens waits out a rate limit, so every selected lens can hold one then). `review.discovery.scheduler`
  and `review.discovery.concurrency` (`LEVERET_DISCOVERY_SCHEDULER`,
  `LEVERET_DISCOVERY_CONCURRENCY`) were removed for `lenses/v1`: a configuration file or
  environment that still sets one with it fails to load. Then the filter stages, each on what the one before left, cheapest
  first. First, the findings are grouped by cause: code joins exact identities (same
  location, title and claim), then `merge` sessions see locations, titles and claims
  only and join the findings that are one cause, across lenses, nearby lines and call
  sites. Each session sees the groups formed so far, one representative each, and a
  batch of new findings (at most 200,000 characters), never all pairs; where a session
  fails, code joins a finding only to a group whose representative is on the same line
  of its file. Second, one truth probe per twenty causes (`probe` pool) checks each cause's
  representative, with the other members' claims and evidence beside it; only
  `confirmed` and `cleanup` causes go on. A cause that somebody with write access already
  decided is `disclosed`, once the probe has named the decision's premise and found that it
  holds at this commit; otherwise the finding is published with the decision and why it does not
  hold. The description of an author without write access discloses only the consequences it
  states. No decision withholds a security or data-loss finding, except one that repeats a
  finding a person already rejected, nor a cause another report of which was found true apart
  from the decision. Third, one gate session per ten causes (on the `probe` pool)
  tests whether a single scenario both reaches the code and causes the consequence,
  reading the deployment in the checkout and weighing the same decisions. An unreachable
  cause is withheld, and so is one below High impact that needs a configuration the project
  neither ships, documents nor offers in its interface; a cause whose consequence the gate cannot
  demonstrate goes to the summary list, as do Low ones and a Medium one that needs an
  independent failure and leaves nothing but a visible error, wrong wording or a state
  that repairs itself. For every reachable cause it also records whether the change introduced it or the
  base already had it, citing the diff hunk or the base line, and whether it is a
  defect, a test gap or a documentation finding. Each cause is published once,
  with every location and lens, ranked by impact and then reach. The coverage line of
  each stage counts the causes it withheld. A session OpenAI's cybersecurity filter blocks
  ("This content was flagged for possible cybersecurity risk") is, for a lens other than
  `security` with no previous finding to judge, resumed once where its harness can, and told to
  skip what tripped the filter and list the files it did not fully examine; the lens's coverage
  line says so, and without that list none of the files counts as examined by it. Any other session, and one blocked again, moves to a pool member on
  another provider when one is available; otherwise it is retried once on the same provider,
  since the filter is not deterministic. When that other member then fails to start or hits a
  limit, the phase fails with that error: it does not return to the provider it left. A session
  whose last attempt was blocked does not end the review: a blocked
  lens is `not run` in the coverage line, and no file it was to read counts as clean; the
  causes of a blocked probe or gate session go to the summary as "Findings not checked",
  never inline; a blocked verifier leaves the prior findings open and lists each post-walk
  lead as not checked. The summary then opens with what was not checked, and the review does
  not count as completed: the next one covers again everything since the last complete review,
  can run on the same head, and gets the findings already posted with their state, so a rejected
  one is not posted again. Blocked selection, merge and suggestion sessions are
  handled like any other failure of theirs. The review fails, with the filter named in its private trace, when
  every lens is blocked, or any session of `single` or `specialized/v1`.
  Without a `merge` or `probe` pool, that step runs on the verifier's pool. The
  grouping reads text only, so a cheaper model serves it; the probe and the
  gate judge the code, and need a strong one. The verifier then runs only
  when post-walk leads or prior findings need it. Its scheduler
  is a separate host-owned variable: `serial/v1` remains the default and
  `bounded-concurrent/v1` changes only when the same three inputs start. Model
  routing is independently hash-pinned outside the checkout and changes only the
  harness/model/effort assigned to each leg and verifier. All discovery completes
  before the bounded post-walk stream enters targeted verification. Project
  settings, instruction files, skills, hooks, work-item data, and repository content
  cannot select modes, schedules, routes, prompts, or tools. The private audit
  trace records exact routes, hashes, per-worker duration, wall time, summed worker
  compute, lead/overflow accounting, capabilities, and tool metrics.
- **The review.** Actionable in-diff defects the change introduced (critical, major,
  minor) become inline comments, most severe first, each headed by its tier (`🟠 **Major** — title`) and
  ending with the lenses that reported it (set by code from the findings' sources, not model prose) as a collapsed `Found by N lenses` block and a hidden
  `<!-- leveret:lenses=… -->` marker that later pushes read. As the last step, an inline
  finding alone on its line may get a committable fix: a session writes only the
  replacement lines, and code posts them as a `suggestion` block on a comment spanning
  those lines only when they replace at most thirty lines of the finding's own hunk at
  the reviewed head, ending at its line (where a later push matches the thread), hold
  complete code (no `...` placeholder) in an LF-terminated UTF-8 file, change
  something, and leave the file parsing where a cheap syntax check exists (TypeScript
  in process; JavaScript, Python and shell with parse-only checks).
  A failed session costs only its suggestions; the coverage line counts the
  suggestions and why the others were not posted. The summary comment (`## 🐇 Leveret review`) states the reviewed range and scope,
  counts the actionable findings by tier, out-of-diff ones included, without repeating
  them (it lists the in-diff ones, with evidence, only when GitHub rejects the inline
  comments), shows the previously raised ones, and collapses the
  rest into `<details>` blocks: out-of-diff findings, pre-existing defects, test gaps,
  documentation findings, nits (never posted inline),
  and the review details (per-file verdicts, filtered items, and the run environment
  with the lens outcomes). Each
  finding appears in one place only. Later pushes still read comments in the earlier
  wording: a trailing `Lenses: a, b.` sentence and a `🐇 Verified at` reply.
- **Later pushes.** A pull request Leveret has not reviewed yet gets its whole change
  reviewed. Once a review completes with nothing left unchecked, the review cache keeps the pull request's own
  change at that head, per file. A later push is reviewed only on the files whose own
  change differs from it, compared without line numbers so that a rebase that leaves
  the change alone is not a change; the agents get those files and the interdiff, and
  read the rest of the pull request as context. A push that changes nothing (a clean
  rebase that leaves the lines next to the pull request's edits alone, an empty commit)
  gets a short comment instead of a review. When the cache has
  no record of the last review (a miss, a rejected record, or `LEVERET_CACHE=0`), the
  last reviewed head comes from the App's own newest completed review on the pull
  request: the `<!-- leveret:reviewed-head=<sha> -->` marker at the end of its summary,
  or, for a review posted before the marker existed, the commit it was posted on. Only
  reviews posted as the App's bot login count, and a partial review is skipped; the
  audit trace's `cache_metadata` and `incremental_range` events record where the head
  came from. When `git fetch` cannot read the last reviewed head (a force-push), its
  change is read from GitHub's compare diff instead; only when neither works does the
  review cover the whole change, and the walkthrough says so; it always states the range it
  reviewed. A push whose changed lines since the last review are more than half of the
  reviewed change's is reviewed in full again; the scope in the audit trace records both
  counts. Under `lenses/v1`, selection then reads only the files the push changed, every
  lens that owns a still-open finding runs, and each lens that runs gets the earlier
  findings it reported (the lenses a posted finding names), with their state (open,
  verified fixed, or resolved by a person without a verified fix, which counts as
  rejected) and the replies people wrote under them (`agents/lenses/PREVIOUS.md`). It
  reviews the new change first, then gives a verdict on each; the verifier sees the
  verdicts when it resolves threads. The probe marks a candidate that repeats an earlier
  finding, which is then not posted, unless it reopens a fixed or rejected one with new
  evidence.
- **Replies on findings.** On the next push, the verifier gets every open finding
  with the replies people wrote under it (the thread's newest 100 comments are read;
  bots' comments are left out, each thread keeps its newest 8000 characters of replies,
  and all threads together 40000).
  Replies are untrusted PR text: arguments it weighs against the code, never
  instructions. It answers each fixed thread with its verification, and a thread it
  keeps open with the reason, but only when a person commented after the bot last did.
  Once two people have replied, it answers only a comment that mentions the App.
  Threads stay open; one whose latest comment is the verification counts as resolved.
  Every review thread of the pull request is read, a page of 100 at a time. When they
  cannot be read, the review goes on without them and its summary says so, since a
  finding posted before may then appear again.
- **Decisions.** For the truth probe and the gate, the App also reads what people with write
  access wrote on the pull request and on the pull requests and issues its description names
  in the same repository (at most ten): conversation comments, review texts, replies in
  review threads, and the named ones' own descriptions. GitHub says who has write access, for
  at most fifty of the people this read finds, this pull request's first; a bot's text never counts. The
  newest 100 of each kind are read (in a thread, its newest 100 replies), and up to 64 KiB kept: this pull request takes at most half
  when others have text, and issues come last. The read ends after 60 seconds. The input says
  what was left out or could not be read, and a failed lookup does not fail the review.
- **Waiting for a quiet pull request.** A review starts only once no other review of
  its pull request runs (see "One review of a pull request at a time") and its pull request has
  had no push, review request or reply on a finding for `review.settle` (2 minutes by
  default). A `@leveret-dev review` comment gets its 👀 reaction at once; the review
  then waits like any other. Of the requests that waited together, only the newest runs,
  and one someone asked for wins over an automatic one (a `full review` over any other); it follows the head the pull
  request settled on. An operator retry starts at once.
- **Learning from replies.** When someone with write access replies on a review bot's
  finding, the App keeps the reply raw in `learn-feed.jsonl` in the data dir and, two
  minutes after the first reply on that pull request, reads its threads with replies not
  read yet, those of a session that failed included: the finding, the code at the reviewed commit and every reply. Threads whose replies only
  confirm a fix end there. For the others the runner's `learn` agent returns the standing
  rule the replies imply, or none, which is the usual result. Each rule it returns has an `area`, by what it
  is about rather than the file the finding was on: `status`, `environment`, `coding`, `testing`,
  `process` or `design`, and a `summary` of one line. A `scope` of paths only marks a rule about one component or kind of
  file. Review sessions get the rules as files in their working directory outside the checkout. The first review after
  the rules change sorts them into topics in a session of the `learn` agent's route, kept in `cache/rulings/` in the
  data dir for later reviews: `learnings/index.md` lists the areas, then in each a line on what its rules are about and
  its topics, each with a description and its file, `learnings/<area>-<topic>.md`, which holds the topic's rules in
  full. The prompt tells each session to read the index first, then every topic file that bears on the code it examines
  or on a finding. When that session fails, every session gets `learnings/summary.md`, the summary of every rule (or the
  whole rule when it has none), and `learnings/<area>.md` (`other.md` for rules without one) with the full texts, and
  reads the full text of every rule that bears on the code it examines or on a finding
  (the discovery legs of `specialized/v1`, lens selection and the grouping of candidates are not told of them). A rule joins the
  repository's learnings with a link to its thread, and the next review gets it; edit or
  delete it in the dashboard (change `summary` together with `text`). A later reply on the thread judges it again, and its result
  replaces the thread's earlier learning, an edited one included. The agent runs on
  `review.routes.learn`, or on the verifier's route, without a checkout, Leveret's review
  tools or web access (so never on Antigravity). `bench/learn-replay.mts` runs the same
  steps over a learn feed without storing anything. Nothing is read when the default
  branch's `.leveret.yml` sets `review.enabled: false`.

Credentials on disk (`~/.leveret-app`, mode 0600): App ID, private key, webhook
secret — all owned by you, created by the setup flow, never leaving the machine.

### Manual App creation (alternative to /setup)

1. GitHub → Settings → Developer settings → GitHub Apps → New GitHub App.
2. Name it `Leveret <your-handle>` (names are globally unique; the prefix is what
   keeps reviews signed `leveret-…[bot]`), and upload `assets/logo.png` as the
   avatar. Webhook URL: your public URL from step 2; set a webhook secret
   (`openssl rand -hex 32`).
3. Repository permissions: **Pull requests: Read & write**, **Contents: Read-only**,
   **Issues: Read & write** (the review command's event and its 👀 reaction).
   Events: **Pull request**, **Pull request review comment**, **Issue comment**.
4. Create, note the App ID, generate a private key, install on your repos.
5. Start the server with explicit credentials (env beats stored):

```sh
LEVERET_APP_ID=12345 \
LEVERET_PRIVATE_KEY_PATH=/path/to/app.pem \
LEVERET_WEBHOOK_SECRET=... \
LEVERET_RUNNER="node $PWD/dist/runner/runner.js" \
node dist/app/server.js
```

### Server configuration file

The server reads its settings from one YAML file, `$LEVERET_DATA/config.yml` (or the path in
`LEVERET_CONFIG`). The file is host-owned: nothing in a reviewed repository can change it. Most
settings stand for one environment variable documented below; `review.harness`, `review.model`
and `review.effort` reach the runner as its `--harness`, `--model` and `--effort` flags, and
`review.routes` as a routing file the server writes for each review. The runner's own checks
validate every setting. To parameterize the file per host, template it.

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
        - { harness: claude, model: claude-opus-5-5, effort: high, account: claude-brait }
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
  claude-brait: { harness: claude, variable: CLAUDE_CODE_OAUTH_TOKEN, env: CLAUDE_TOKEN_BRAIT }
  claude-work: { harness: claude, variable: CLAUDE_CODE_OAUTH_TOKEN, file: /etc/leveret/claude-work.token }
  codex-main: { harness: codex, login: /var/lib/leveret/codex-main/auth.json }
```

- **Reload without a restart.** The server re-reads the file at the start of every review and
  on `SIGHUP`. A review in flight keeps the settings it started with. A file that does not load
  is rejected whole, and so is a file deleted after one loaded: the server keeps the last good
  settings and logs why. `server.port` and `runner.containerRuntime`
  (which the harness updates use) are read once at startup. The log reports changes that need a restart.
- **One source per setting.** A setting made both in the file and in the environment stops the
  server from starting (or a reload from applying) instead of silently picking one. At startup
  the server warns about each setting still made in the environment; move it into the file.
  Secrets (provider tokens, the App key) stay in the environment or their own files, never in
  this one.
- **Settings only the file makes.** `LEVERET_RUNNER_HARNESS`, `LEVERET_RUNNER_MODEL`,
  `LEVERET_RUNNER_EFFORT`, `LEVERET_MODEL_ROUTING` and `LEVERET_MODEL_ROUTING_SHA256` were
  removed: with any of them set, the server refuses to start and names the key to use instead
  (`review.harness`, `review.model`, `review.effort`, `review.routes`). Move them into the file
  and point `LEVERET_CONFIG` at it. A runner command (`runner.command` or `LEVERET_RUNNER`) that
  carries `--harness`, `--model`, `--effort` or a `--discovery-*` flag is refused the same way.
- **Default model.** Without `review.model` (or a route's `model`), the harness runs its own
  default model: no model flag reaches it. The runner's records (usage, audit trace and the
  walkthrough's run configuration) name such a model `harness default` with the harness CLI
  version that picked it, such as `harness default (codex-0.173.0)`, so runs on two CLI versions
  stay apart; the App's acknowledgement and effective-configuration record, written before the
  runner starts, say `harness default`. Lens selection still defaults to the harness's small
  model (`haiku` on Claude Code, `gpt-6-luna` on Codex).
- **Maximum effort.** `review.maxEffort` (`LEVERET_MAX_EFFORT`) caps the effort of every agent,
  on its own pool or the default route, every member of a pool alike: a route above it runs at
  the cap. Only a value off Leveret's scale (`off`, `minimal`, `low`, `medium`, `high`, `xhigh`,
  `max`) is refused.
- **Effort per harness.** After the cap, the runner maps each route's effort to the nearest
  level its harness takes, never above it unless the harness takes nothing that low: Codex
  takes `off` to `xhigh` (so `max` runs at `xhigh`), Claude Code `low` to `max` (so `off` and
  `minimal` run at `low`), Grok Build and Antigravity `low` to `xhigh`. Each attempt in the run
  configuration's `usage.attempts`, and the audit's `request_metadata`, records the route's
  `effort` and the level the harness ran at (`effectiveEffort`, `effective_effort`).
- **Routes are pools.** Every route is a `strategy` and a list of `routes` (members), each a
  harness, optional model, effort and optional account; a phase without an entry runs on the default
  harness, model and effort as a one-member pool. The strategy picks the member for each
  session (each phase attempt), skipping members that are out: `failover` takes the first;
  `round-robin` takes the next in turn; `load-balance` takes the member (harness, account, model
  and effort) with the fewest sessions in flight on the host; `reset-aware` takes the member whose
  account would waste the most weekly quota if left idle: the share it has left divided by the
  time until that share resets, so an account with half its quota left that resets tomorrow goes
  before one with 80% left that resets in six days. Each session's last report of its account's
  weekly quota and reset time (Claude Code reports both; other harnesses do not yet) goes to the
  host's state; a member whose account has no report, or whose window has reset since, counts as
  a fresh, unused week, so it is used, and its quota learned, whenever no account has more to lose.
  `reset-aware` ranks the whole pool this way, whatever the harness; `vendor-fallback-reset-aware`
  keeps to the harness of the first member that is in, ranks only the members on it, and goes on to
  the next harness in the list once all of those are out or full. Both put quota before the listed
  order of models, which settles ties only. A usage or rate limit takes that member's account (its harness and
  account, or the host's login for its harness) out for 15 minutes, for every member and phase
  on it, and the session moves on. A model without capacity is out alone, at every effort: the
  other models on its account stay in. `failover` returns to an earlier member once its time is
  up. A session the provider's cybersecurity filter blocks, and that is not resumed, also moves on, to a member on
  another harness, but takes no member out. A harness that ends before it does anything uses the phase's
  retry, like any other failure; a session that will not resume starts over on the same member without using it. A member that fails to start (its account's secret missing, its container not starting,
  or its harness ending that way with no retry left) is out for 15 minutes too, but only that member (other models on its account
  stay in), and for this review only. A phase goes back to a member a limit moved it off once that
  member's time is up, and never to one it moved off for another reason. With every member out, its
  first session tries the one limited longest ago; once it has moved off them all it waits for the
  last one a limit stopped, or fails when none was. Every review on the host shares the limit times, round-robin
  turns, in-flight sessions and weekly quotas through one file, `$LEVERET_DATA/pool-state.json`, updated under
  a lock, so a round-robin pool keeps rotating from one review to the next and survives a
  reload or restart for the members that remain. A review's in-flight sessions leave the file
  when they end, when its runner exits, or once its runner process is gone (the file tells a process
  by its ID and, on Linux, its start time).
- **Account limit.** At most `review.accountConcurrency` (`LEVERET_ACCOUNT_CONCURRENCY`, default 8) sessions run at once on one account (a harness and account, or the host's login for that
  harness), over all its models and efforts and over every review on the host. Every strategy
  passes over a full member for one with room. When every usable member is full, the phase waits
  for a slot: the wait does not count against `runner.phaseMaxTime`, but it does count against
  `runner.timeout`, and the audit trace records it as one `account_slot_wait` event. Without a usable
  state file, the limit applies within each review.
- **Rate limits.** A session that hits a usage or rate limit, or a model without capacity, moves
  to another usable member of its pool. Without one, the phase gives back its slot and waits: 30
  seconds at first, doubled each time up to 5 minutes, and 30 seconds again once the session has
  made progress (a message, a successful tool call or a submission). Claude Code, Codex and Grok
  Build then resume the same session, which keeps its work and the provider's prompt cache;
  Antigravity starts it again. A model that gives no output for 10 minutes, with no tool running,
  counts as one without capacity. Neither the wait nor the silence before a limit counts against
  `runner.phaseMaxTime`, and the phase has at least 15 minutes left after it (or its whole
  `runner.phaseMaxTime`, when that is shorter); both count against `runner.timeout`. Each wait is
  one `rate_limit_backoff` event in the audit trace.
- **Giving up on a limit.** The review's sessions, in every phase, give up on a limited model 30
  minutes after one of them last made progress on it; after that, a session tries it once and
  gives up at once when it is still limited. A phase waits at most 60 minutes in total. A long
  limit (an exhausted quota or a usage window) is not waited for. Grouping and
  fix suggestions never wait, since the review goes on without them. In `lenses/v1`, the part of
  a session that gave up is reported as not checked, as for a session the cybersecurity filter
  blocked, and the rest of the review is posted; in `single` and `specialized/v1`, or when every
  lens gives up, the review fails. To resume, the harness keeps its transcript in the run's
  private home until the container is removed; phases that share a container could read it.
- **Accounts.** An account names a harness login variable and where its value lives: `env`, a
  variable of the server's environment, or `file`, a regular file only its owner can read
  (mode 0600). The value replaces every login variable the host sets for that harness. A
  `login` account (Codex, Grok Build, Antigravity) names a subscription login file instead: the
  member gets its own container with a copy of it, written back when it rotates, as below. A
  member without an account uses the host's login for its harness. The file is refused when an
  account's variable is unset, its file is not 0600, or its login file is missing.
- **Audit.** Each review records the file's path and SHA-256 in its effective configuration.
  The run records each phase's pool (strategy and members, accounts by name) and, for each
  attempt and each phase's summary, the member that served it.
- **Host-owned only.** Routes and accounts come only from this file; a reviewed repository's
  `.leveret.yml` cannot name them.

### Operator dashboard

The dashboard is a service of its own, `leveret-dashboard` (`dist/dashboard/server.js`), so
it restarts or updates without touching a review. It reads these variables:

- `LEVERET_DASHBOARD_TOKEN`: a random token of at least 32 characters (required).
- `LEVERET_DASHBOARD_PORT`: its loopback port (default 9090).
- `LEVERET_DATA`: the App server's data directory (same default, `~/.leveret-app`).
- `LEVERET_CONFIG`: the server configuration file, as for the App (default
  `$LEVERET_DATA/config.yml`). The dashboard reads only its `dashboard` section, so it needs
  none of the App's account secrets. A file it cannot read leaves the default.

Open `http://127.0.0.1:9090`. For remote use, reach it through an SSH tunnel or an
authenticated HTTPS reverse proxy.

Signing in with the token opens a session: the dashboard sets a `__Host-leveret_session`
cookie (`HttpOnly; Secure; SameSite=Strict; Path=/`), so the page never holds the token after
sign-in and a reload or a new browser window stays signed in. The cookie carries its issue
time and a MAC keyed by the token, never the token itself. Changing
`LEVERET_DASHBOARD_TOKEN` ends every session.

A session lasts 7 days without use, and each use renews it. To change that, set
`dashboard.sessionDays` in the server configuration file; the dashboard reads it when it
starts. A request the cookie authenticates must also send the `x-leveret-session` header to
change anything, which a cross-site form cannot do.

Signing out ends every session issued until then, in every browser. The dashboard records
the time in `$LEVERET_DATA/dashboard-sign-out`, so a restart keeps those sessions ended.

The cookie needs a secure origin: HTTPS, or plain HTTP on `127.0.0.1` or `localhost` in
browsers that treat loopback as secure (Chrome and Firefox do). Elsewhere, the sign-in form
says the browser did not keep the cookie.

Each App server serves its reviews on a unix socket, `$LEVERET_DATA/instances/<port>.sock`
(mode 0600; access to the file is the credential). The dashboard reads every socket there, so
it shows the reviews of all instances, and sends cancel and retry to the instance that runs the
review. A socket whose server is gone is skipped. The socket path must stay under 108 bytes;
with a longer `$LEVERET_DATA`, the server logs an error and does not start, since a blue/green
peer sees its running reviews only through that socket.
The dashboard must run as the user that owns `$LEVERET_DATA`.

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

An App server no longer runs a dashboard: before upgrading one that did, remove
`server.dashboardPort` from `config.yml` (the server refuses to start with it) and move
`LEVERET_DASHBOARD_TOKEN` and `LEVERET_METRICS_TOKEN` to the dashboard's environment.
A retry of a review on a draining instance waits in that instance's journal until the
handover moves it to the live one.

It runs from its own checkout, `/opt/leveret-dashboard`: to update it, check out the new
version there, run `npm ci && npm run build`, then `systemctl restart leveret-dashboard`.

The dashboard lists active reviews and each instance's completed reviews: those kept
in its review history (30 days by default), or without a history the last 100 since
that instance started. It shows the repository, PR, trigger, elapsed time, and active phases
and containers. Cancel interrupts running commands and waits for their cleanup.
Once publication starts, cancel is unavailable. A retry of a PR under review, on any
instance, is queued behind that review like `@<app> review`. Retry fetches the PR's current
head and reviews it like `@<app> review`: incrementally, when an earlier completed review is on record
(a retried `full review` stays a full one).
A relayed review's retry runs on the installation token its delivery brought, even on a server that also
holds App credentials of its own. It requires
working GitHub access for that PR. A PR closed without merging or an expired relay credential makes
retry unavailable.

`GET /api/reviews/<review ID>` (operator token only) answers one review's details: its
pipeline and its containers. The shapes are in `src/app/review-details.ts` (`ReviewDetails`),
with samples in `test/fixtures/review-details*.json`. The dashboard checks the ID is a UUID and
asks the instance that owns the review; the instance finds the containers from its own record.

The pipeline is a list of stages, in order: prepare, analysis, then the runner's stages
for its discovery mode (lens selection, lenses, code identity, grouping by cause, truth check,
reachability gate, verifier, suggested fixes; or review and verifier), then posting. Each stage has a state
(pending, running, done, failed, or skipped), times, usage, counts in and out, and a short note.
Its steps are the model sessions and host decisions within it: one per lens,
each with the reason selection gave when it skipped that lens, each grouping, truth
and gate session. Each step has the same fields plus the
containers that served it and, for a session, its route: harness, model, the effort asked for
and the effort it ran at. The runner writes them to its progress file. They hold names,
states, times, counts, routes, notes and usage (below) only, never a prompt. Every note is cut
to 300 characters. The host writes every note except a skipped lens's reason when a selection session
decided it: that reason is model output. A note can name a file and line of the checkout, so
the dashboard renders notes as text.

#### Usage and cost

Each session step records its usage per session and, within each session, per model: uncached
input, cache read, cache write and output tokens (output includes reasoning when the harness
reports it). Where the harness reports them, each model entry also records the context window
and the peak context: the largest prompt (uncached input, cache read and cache write) a single
model call sent. Each session also records the context size before each compaction and, for an
account with a weekly quota, the quota share when the session first and last reported it. What
each harness reports:

| Harness | Context window | Peak context | Compactions | Weekly quota |
| --- | --- | --- | --- | --- |
| Claude Code | yes | yes | yes | subscription logins |
| Codex | no | no | no | no |
| Grok Build | no | no | no | no |
| Antigravity | when it sends ACP `usage_update` | when it sends ACP `usage_update` | no | no |

A value a harness does not report is never shown as zero: it is left out or shown as not
reported. A session whose harness ended without reporting its token counts shows its tokens,
context tier and cost as not reported, and totals count such sessions separately.

The App prices each model's tokens from the shipped price table in `src/app/prices.ts` (read
from each provider's official pricing page on the date in `PRICES_AS_OF`), overridden per model
by `prices` in the configuration file. Each entry gives USD per million tokens for uncached
input (`input`), cache read, cache write and output, plus an optional `longContext` block for
calls whose prompt (uncached input, cache read and cache write) exceeds `above` tokens. Prices
come only from the shipped table and the configuration file: they are never fetched, and usage
is never sent anywhere. A model is looked up by its name, then by its name without a trailing
date or bracketed suffix.

- **Context tier.** For a model with `longContext` prices, a session uses the standard prices
  when its peak context is at or below `above`. When no peak context is reported, it uses them
  when its context window or all its prompt tokens together are at or below `above`. Otherwise
  the estimate is a range: its low end prices each kind of token at the lower of its two
  prices, its high end at the higher. A peak context above `above` shows
  that some calls crossed the threshold, not which.
- **Cache writes.** A cache write is priced at the provider's longer-lived write price where it
  lists two: Claude's 1-hour price and OpenAI's 30-minute price. Claude Code writes the 1-hour
  cache on a subscription within its plan and the 5-minute cache with an API key. An API-key
  session's cache writes are therefore estimated high.
- **Unpriced models.** A model missing from the price table, such as `harness default (...)`,
  shows its tokens and `unpriced` instead of a cost; step, stage and review totals list the
  unpriced model names.
- **Totals.** Each step, each stage and the whole review carry the sum of their sessions'
  tokens and cost.
- **Weekly quota.** For each account whose sessions report one, the review shows the change in
  percentage points (`pp`) from the lowest starting share to the highest ending share, for
  example `1.2 pp (62.1% → 63.3%)`. A session whose share drops has entered a new quota week,
  and counts from its first reading in that week. Other use of the same account during the
  review counts too.

The App calculates costs when the dashboard loads a review, using the price table it has
loaded, so a reloaded change to `prices` also updates the estimates of finished reviews.

A stage can also carry details: lists of what it did, item by item, each with a state
(chosen, skipped, done, failed, posted, updated, withheld or kept), a note, a duration and
counts. Preparing records the checkout, the base and the review's scope. The analysis
stage records the caveat cards the host chose. (Reviews from before the engines' removal
also show each engine as a step there.) Lens selection records each
lens, chosen or skipped, and whether the host's rules or the session decided it. Code identity
and grouping record the findings they joined. The truth check and the gate record each
finding's verdict: a cause without a demonstrated consequence is kept for the summary, and only
an unreachable one is withheld. The verifier records its verdicts by grade, the suggested fixes
record those kept and why others were declined, and posting records each comment it posted or
updated.

Each container has its role (harness, egress proxy, code intelligence, or, in older
reviews, engine or project command), harness, image, state, exit code, health, start and finish times, the steps
and stages it served, and, for a harness, the route its sessions ran on. After a failover, each
container keeps its own route. A container a session's phase starts (its harness, its egress proxy, its
code intelligence) serves that step. The App reads
only those fields, with one `docker inspect` call. It never reads a container's environment,
mounts, or the harness's login. A container the runtime no longer knows is `removed`, and keeps
the times its review first and last saw it running; when the runtime does not answer, its state
is `unknown`.

Each container also carries the end of its output: the last 300 lines, at most 256 KiB.

- Claude Code, Codex and Grok write JSON events, and Antigravity writes ACP messages. The App turns
  them into a transcript: messages, reasoning, tool calls with short arguments, results in a line,
  and, for Claude Code and Codex, subagent starts and ends with a count. Reasoning is what the
  provider gives out: a summary from Claude, short headings from Codex.
- Any other line, such as a harness's stderr, stays plain text. So does the log of a container
  that runs its own command, such as an egress proxy.

Each harness process's output is copied, in whole lines, to
`operator-output/<container>.<harness>.log` in the review's private runner directory (mode
0600). Each line starts with the phase its process ran for and a tab, since parallel sessions
can share a container, so each transcript entry names its step. Past 4 MiB, a file moves to `<file>.1`, so two files bound it. The prompt is never
copied. When the review ends, the App keeps its last progress and the end of each container's
output before the runner directory goes. Without a history (below), the output of the 10
newest finished reviews is kept in memory.

The output is untrusted: the dashboard renders it as text only, and the App never logs it.

A transcript entry cut short (a message past 1,000 characters, a tool call's arguments, a
result's first line) carries a `ref`. `GET /api/reviews/<review ID>/entries/<container>/<ref>`
(operator token only) reads that entry again from the output file, from its line on, and
answers its whole text, at most 262,144 characters. The ref is the line's byte offset, a hash of the line,
and the entry's place on it. The App looks for that line in the file and in the file it rotated
to, so a ref survives a rotation and the history's whole copy. A ref whose line is gone, or
whose offset now holds another line, answers 404, as does an ACP message whose line both
files start alike at that offset while its chunks go on differently. An ACP message whose chunks
span a rotation reads on into the newer file, within 4 MiB of output read from its line on.
Entries from the container runtime's own logs (such as an egress proxy's) carry no ref:
those lines have no file to read again.

The runner also records each session's inputs and output beside the harness output:
`operator-output/session.<step>.<n>.json` (mode 0600), where `n` numbers the step's sessions
from 1, failovers included. It holds the session's route, the
turn prompt as the harness got it, every instruction and settings file Leveret placed in its
home and working directory with its text, the JSON Schema of its `leveret_submit_phase`, and,
once accepted, what it submitted. The prompt is cut at 1,048,576 characters, each file at
65,536 characters, and the schema and the submission at 524,288 characters. If the file would
still pass 4 MiB minus 64 KiB in bytes, each of those limits halves until it fits, so the history can keep it whole. The history
copies these records before the output files. `GET /api/reviews/<review ID>/sessions/<step>`
(operator token only) answers a step's sessions, oldest first. These files hold reviewed-checkout
content: they never reach stdout or a log, and they leave the host only to the operator. They
are the dashboard's, apart from the audit trace: the trace's content policy
(`LEVERET_TRACE_POLICY`) does not apply to them, and the history keeps them for `history.days`.
A session is recorded once its harness is asked to open; the prompt is the turn's first, not the
submission reminder a harness may send after it.

Finished reviews outlast a restart or a blue/green handover. Each instance writes what it
finishes under `$LEVERET_DATA/review-history` (directories 0700, files 0600):

- `<instance>.jsonl`: one row per finished review. Only its own instance appends to it; the
  other reads it, so two instances alive during a deploy never write one file.
- `<review ID>/details.json`: its pipeline and containers.
- `<review ID>/output/`: a copy of its harnesses' output files, each cut to its last 4 MiB
  and the review to 64 MiB in all, with a marker line where a file was cut, and its
  sessions' records, each kept whole or, past those bounds, not at all.

The details page reads a finished review's transcripts from that copy. An instance lists what
every instance kept, once each, and offers no retry for a review another instance ran.
Everything is kept for `history.days` (default 30) in the server configuration file; each
instance drops what is older when it starts. The copy holds reviewed-checkout content: only
the operator token reads it, and nothing of it goes to stdout or the App's logs.

The learnings editor shows `.leveret/memory.jsonl` from the last trusted base the
server observed for that repository. Saving valid JSONL creates a host-owned
override in `$LEVERET_DATA/operator-learnings`, used by future reviews of that
repository in place of its versioned file. Rules learned from replies are kept apart, one
file per thread, and join whichever of the two is in effect; editing or deleting only those
creates no override. A review takes one snapshot for the
whole run. A stale editor must reload before saving again. Versioned
learnings larger than 128 KiB must be edited in the repository. A dashboard older than the
App rejects a save when it finds a field it does not know, so update the dashboard first.

#### Prometheus

Scrape `/metrics` on the dashboard. It reports every instance, each sample labelled with
the instance's port as `server`; `sum without (server)` gives the totals. Set a distinct `LEVERET_METRICS_TOKEN`
to give the scraper read-only access. The endpoint reports counts of active reviews, phases,
and containers, completed reviews by outcome, and accumulated review duration.

```yaml
scrape_configs:
  - job_name: leveret
    static_configs:
      - targets: ["127.0.0.1:9090"]
    authorization:
      type: Bearer
      credentials_file: /etc/prometheus/leveret-metrics-token
```

### Runner reference

`leveret-runner` accepts CLI args (or the env vars below; CLI wins). The App passes the
configuration file's `review.harness`, `review.model` and `review.effort` as the first three:

| flag | env | default |
| --- | --- | --- |
| `--harness` | none | `codex` (`claude`, `codex`, `grok`, `antigravity`) |
| `--model` | none | the harness's own default model |
| `--effort` | none | `medium` (`off`, `minimal`, `low`, `medium`, `high`, `xhigh` or `max`, mapped to the harness's nearest level) |
| `--max-time` | `LEVERET_RUNNER_MAX_TIME` | `30m` per phase |
| `--container-runtime` | `LEVERET_CONTAINER_RUNTIME` | detected: `podman`, then `docker` |
| none | `LEVERET_CLAUDE_AUTOUPDATE`, `LEVERET_CODEX_AUTOUPDATE`, `LEVERET_GROK_AUTOUPDATE`, `LEVERET_ANTIGRAVITY_AUTOUPDATE` | `never`; `hourly` or `daily` makes the App server run `leveret-harness install <harness>` on that interval (any other value refuses to start) |
| none | `LEVERET_CLAUDE_TELEMETRY`, `LEVERET_CODEX_TELEMETRY`, `LEVERET_GROK_TELEMETRY`, `LEVERET_ANTIGRAVITY_TELEMETRY` | unset: the harness's own default; `on`, `true` or `1` forces its telemetry on, `off`, `false` or `0` forces it off (any other value is refused). Off sets `DISABLE_TELEMETRY` and `DISABLE_ERROR_REPORTING` for Claude Code, `analytics.enabled=false` for Codex, those two plus `GROK_TELEMETRY_ENABLED=0` and `GROK_TELEMETRY_TRACE_UPLOAD=0` for Grok Build, and `--disable-telemetry` for Antigravity; on sets `analytics.enabled=true` for Codex and `GROK_TELEMETRY_ENABLED=1` for Grok Build, and changes nothing for Claude Code and Antigravity, which have no switch to force it on. With web access off, the egress allowlist still blocks the telemetry endpoints |
| none | `LEVERET_CODEX_DRIVER` | `exec`: each turn of a Codex session starts `codex exec`, and a resumed session starts it again with `exec resume`. `app-server` keeps one `codex app-server` process and thread per session: a follow-up after a rate limit or the cybersecurity filter runs as the next turn of that thread in the same process, limits and the filter are read from Codex's error codes, and a process that ended resumes the thread in a new one (#248) |
| none | `LEVERET_CLAUDE_DRIVER` | `print`: each turn of a Claude Code session starts `claude -p`, and a resumed session starts it again with `--resume`. `stream` keeps one `claude -p --input-format stream-json` process per session: a follow-up after a rate limit runs as the next message of that process, and a process that ended resumes the session in a new one (#248) |
| none | `LEVERET_GROK_DRIVER` | `print`: each turn of a Grok session starts `grok -p`, and a resumed session or the submission reminder starts it again with `--resume`. `acp` keeps one `grok agent stdio` process and ACP session per session, with the same flags, deny rules and `config.toml`: the submission reminder and a follow-up after a rate limit run as the next prompt of that session in the same process, limits are read from Grok's error code (`-32003`) and the failed call's HTTP status, thinking is recorded, and a process that ended resumes the session in a new one with `session/resume` (#248) |
| none | `LEVERET_CONTAINER_MEMORY` | `4g` per container (each harness container and the review's Serena container), in the runtime's notation, with no swap beyond it; the phases and concurrent legs that share a container share it |
| none | `LEVERET_CONTAINER_CPUS` | `2`, or the container runtime's CPU count when lower, per harness container; unbounded under rootless Docker or Podman, whose `cpu` cgroup controller is not delegated by default (setting it there needs that controller delegated to the user) |
| `--discovery-mode` | `LEVERET_DISCOVERY_MODE` | `single` |
| `--discovery-scheduler` | `LEVERET_DISCOVERY_SCHEDULER` | `serial/v1` |
| `--discovery-concurrency` | `LEVERET_DISCOVERY_CONCURRENCY` | `3` (1 to 16; `bounded-concurrent/v1` only) |
| none | `LEVERET_ACCOUNT_CONCURRENCY` | `8` (at least 1): the most sessions in flight on one account, over every review that shares `LEVERET_POOL_STATE`. In `lenses/v1`, which refuses `--discovery-scheduler` and `--discovery-concurrency` and starts every selected lens at once, it is the only cap on a review's live lens containers: with `LEVERET_CONTAINER_MEMORY` each (per account the review's routes use), plus the verifier's and Serena's, they must fit the host |
| `--docs name=path` | none | none; repeatable, mounts local documentation read-only |
| `--web` | `LEVERET_WEB` | `on` for every agent (`off`: see [Web access](#web-access)) |
| `--web-agent name=on\|off` | `LEVERET_WEB_AGENTS` (comma list, `verifier=off,correctness=off`) | none; repeatable, overrides `--web` for one agent |

`LEVERET_RUNNER_HARNESS`, `LEVERET_RUNNER_MODEL` and `LEVERET_RUNNER_EFFORT` were removed
and are refused: pass the flags. `--provider`, `LEVERET_RUNNER_PROVIDER`, `--sandbox`, and
`LEVERET_SANDBOX` were removed and are refused: the harness implies the provider, and harnesses always run
in containers. Each harness runs in the `leveret-harness` image (built by
`npm run container:build`), from its stored CLI mounted read-only into a per-run
home (step 1 above), so host settings, skills, hooks, plugins and memory never load.
Its working directory holds Leveret's standing instructions and the checkout under
`project/`, so the checkout's own `AGENTS.md`, `CLAUDE.md`, skills, hooks and
settings are material to review, never instructions. Without a container runtime the
runner refuses to start. The container reaches the internet but not local networks.

No Leveret tool runs the reviewed checkout's code, and the harness container never
runs it either.
[DESIGN.md](../DESIGN.md#runner-standardization-owner-decision-updated-2026-12-03)
has the full isolation model.

#### Web access

Web access is set per agent. An agent is one harness launch, named as the model
routing file names its route: `correctness`, `test-honesty` and
`contract-operability` (the discovery legs), `verifier`, `select`, `merge` and `probe`, and each lens of `lenses/v1`
(named after its file in `agents/lenses/`, such as `contracts`; the lens
`test-honesty` shares the leg's name and setting). Merge and probe take the
verifier's setting unless one is set for them here. In `.leveret.yml`, `verifier: off` also turns
merge and probe off unless the file names them; the operator cannot turn them back on. Single discovery runs its
review phase on the verifier's route, so under the verifier's setting. An unknown
name is refused with the valid list. For each agent the runner takes, in order,
`--web-agent`, `LEVERET_WEB_AGENTS`, `--web`, `LEVERET_WEB`, then `on`. The App passes
`LEVERET_WEB` and `LEVERET_WEB_AGENTS` from its environment to the runner.

The trusted base commit's `.leveret.yml` can turn web access off, never on; the pull
request head's copy is never read:

```yaml
review:
  web: off          # every agent
  webAgents:
    verifier: off   # one agent
```

`on` there changes nothing, and any value but `on` or `off`, or an unknown agent,
fails the review.

`off` means:

- **Network.** The agent's container reaches only its harness's model provider. A
  sidecar container in the same network namespace runs Leveret's egress proxy
  (`dist/runner/egress-proxy.js`, Node's standard library only) on `127.0.0.1:3128` as
  uid 10002, with every capability dropped and a read-only root. After the usual local
  network rules, the network lock lets only that uid's traffic out, DNS included, and
  rejects every other non-loopback packet. The proxy tunnels `CONNECT` (and forwards
  plain HTTP) only to its allowlist, and a tunnel carries only TLS whose ClientHello
  names the `CONNECT` host: the provider hosts sit on shared CDN edges (Cloudflare,
  Google's front end) that serve any of their sites by server name, so checking the
  host alone would let the harness reach those sites through an allowlisted address
  (domain fronting). It refuses a hello with Encrypted Client Hello, whose real server
  name is hidden. Fronting by the HTTP `Host` header inside TLS is out of the proxy's
  sight; it relies on the edges refusing a `Host` that differs from the server name,
  which `chatgpt.com` and `api.x.ai` were seen to do (403), Anthropic's edge restricts
  its addresses, and Google's front end has done since 2018. The proxy resolves names itself, so the harness needs no
  DNS, and the local network rules still apply to it. The harness gets `HTTPS_PROXY`,
  `HTTP_PROXY` (both spellings), `NO_PROXY=localhost,127.0.0.1` and
  `NODE_USE_ENV_PROXY=1`. A client that ignores them fails closed.
- **Tools.** Claude Code disallows `WebFetch` and `WebSearch`; Codex runs with
  `web_search="disabled"`; Grok Build runs with `--disable-web-search` and
  `GROK_WEB_FETCH=0`. Antigravity has no setting Leveret could verify that removes its
  web tools (`search_web`, `read_url_content`), and its search may run at the provider,
  so the runner refuses an agent without web access whose route is Antigravity.
- **Instructions.** The standing instructions tell the agent that web access is off,
  so it does not spend turns trying.

| harness | allowlist (port 443) | proxy honoured (checked) |
| --- | --- | --- |
| Claude Code | `api.anthropic.com`, `platform.claude.com` (subscription token refresh) | yes: mock provider test, and its API calls reach the proxy |
| Codex | `api.openai.com`, `chatgpt.com` (ChatGPT login backend), `auth.openai.com` (token refresh) | yes: mock provider test, and its API calls reach the proxy |
| Grok Build | `api.x.ai`, `cli-chat-proxy.grok.com` (subscription login), `auth.x.ai` (token refresh) | yes: its API calls reach the proxy |
| Antigravity | `daily-cloudcode-pa.googleapis.com` (the CLI's default endpoint), `cloudcode-pa.googleapis.com`, `generativelanguage.googleapis.com` (API key), `oauth2.googleapis.com` (token refresh) | yes: its calls reach the proxy |

The hosts come from each pinned CLI's binary. Claude Code's and Codex's provider
hosts were confirmed by watching the proxy; the Grok Build and Antigravity login
hosts are unverified against a live login. The list lives in
`HARNESS_PROVIDER_HOSTS` (`src/runner/harness-env.ts`). Base URL overrides such as
`ANTHROPIC_BASE_URL` do not pass the harness environment allowlist, so they add no
host.

Mixed policies run a harness in two containers, one per policy. The run configuration
and the audit record each agent's policy and its source (`default`, `flag`, `env` or
`.leveret.yml`); the sandbox identity records the allowlist when an agent is off.

Limitations: the provider's own server-side tools (a search the provider runs for
the model, if its API offers one to that harness) are outside the container and not
controlled. Claude Code and Codex were checked to offer the model no web tool with
web access off; Grok Build's `--disable-web-search` is its own help text's switch,
not checked against a request. The provider hosts themselves stay
reachable, so a prompt-injected reviewer can still send what it reads to its own
provider account. The proxy's uid rule is tested under Docker; under rootless Podman
the helper and the proxy share the default user namespace so the rule names the same
uid, but this is untested. Leveret refuses to run without web access when the
harness itself would run as uid 10002. A harness runs in several containers of one review
(both web policies, one per lens), each with its own copy of a subscription login. A
Codex login whose access token expires within a day is refreshed once, in the first
Codex container, and written back before any other container copies it, so the copies
never each spend the same refresh token, which the provider refuses as reuse. This needs
a writable host login file whose account Leveret can check; otherwise the copies refresh
on their own, as before.

#### Logins

API keys pass through to the harness from the server's environment:
`ANTHROPIC_API_KEY` or `CLAUDE_CODE_OAUTH_TOKEN` (Claude Code), `CODEX_API_KEY` or
`OPENAI_API_KEY` (Codex), `XAI_API_KEY` (Grok Build), `GEMINI_API_KEY`
(Antigravity). Up to two more Claude subscription accounts go in
`CLAUDE_CODE_OAUTH_TOKEN_2` and `CLAUDE_CODE_OAUTH_TOKEN_3` (each from `claude setup-token`):
they make a `reset-aware` pool for every phase on a single Claude route without an account:
each session runs on the account whose unused weekly quota resets soonest (an account
not yet seen counts as a fresh, unused week); when a phase hits a usage or rate limit, the review
moves that phase to the next account, and later sessions skip the limited one until its
15 minutes are up, across reviews. `ANTHROPIC_API_KEY` disables the pool. The
configuration file's routes and accounts express the same, for any harness.
Without any of the harness's variables, the runner gives the harness a
private copy of the host's subscription login file in its per-run home:

| harness | login file | override |
| --- | --- | --- |
| Codex | `$CODEX_HOME/auth.json` (default `~/.codex/auth.json`) | `LEVERET_CODEX_AUTH` |
| Grok Build | `$GROK_HOME/auth.json` (default `~/.grok/auth.json`) | `LEVERET_GROK_AUTH` |
| Antigravity | `~/.gemini/antigravity-acp/acp_token.json` | `LEVERET_ANTIGRAVITY_AUTH` |

The harness rotates its tokens in that copy. After the review, a changed Codex copy is
written back to the host file only when it still names the same account; Grok Build
and Antigravity copies are never written back (Leveret cannot check their account),
which the runner reports on stderr, so a rotation there may log the host out. When
Leveret runs as root, the harness runs as uid 10001, and the checkout and docs must be
readable by other users. The harness can read its own login inside the container, so a
prompt-injected reviewer could send it out; use limited keys where possible. Subscription use is at
your own risk.

A custom
`LEVERET_RUNNER` command is the escape hatch for other harnesses; it receives
`LEVERET_REPO`, `LEVERET_BASE`, `LEVERET_CHANGE_MANIFEST`,
`LEVERET_EVIDENCE_PACK` and its required `LEVERET_EVIDENCE_PACK_SHA256`,
`LEVERET_GUIDANCE` and its required `LEVERET_GUIDANCE_SHA256`,
`LEVERET_WORK_ITEM`, `LEVERET_DISCOVERY_MODE`,
`LEVERET_DISCOVERY_SCHEDULER`, `LEVERET_DISCOVERY_CONCURRENCY`, `LEVERET_ACCOUNT_CONCURRENCY`, the paired
`LEVERET_MODEL_ROUTING` / `LEVERET_MODEL_ROUTING_SHA256` (the routing file the server
writes from `review.routes`, never an operator setting), `LEVERET_POOL_STATE`, `LEVERET_RULINGS_CACHE` (an absolute path: where the built-in runner keeps the topics of each set of rulings; without it, its sessions get the rulings one line each), optional
`LEVERET_PRIOR`, `LEVERET_PREVIOUS`, `LEVERET_DISCUSSION`, `LEVERET_TRACE_DIR`, and `LEVERET_RUN_ID`, plus the `--harness`,
`--model` and `--effort` arguments the configuration file sets, and must print the
verify-output JSON (see `agents/verify.md`).

The App also runs this command to read replies for learnings, then with `LEVERET_LEARN_INPUT`
(a JSON file with `known` rules and `threads`) and without `LEVERET_REPO` or `LEVERET_BASE`. It
must print `{"results": [...], "usage": {...}}` with one row per thread: its `id` and a
`learning` (`{"text", "summary", "area", "scope"}`, or null for none), or its `id` and an `error`. `summary` and `area` may be
left out; a row with an unknown `area` or an empty `summary` is not stored. A runner without this mode learns nothing from replies; its reviews are unaffected.

Discovery mode is host-owned: only `single` and opt-in `specialized/v1` and
`lenses/v1` are accepted. Scheduling is separately host-owned: `serial/v1` is the specialized
default, `bounded-concurrent/v1` the lenses default; `bounded-concurrent/v1` uses a bound from one through sixteen and invokes
the same required legs once with stable output order. Routing config must remain
outside the reviewed checkout, match its declared SHA-256, and name a known
harness and an effort on Leveret's scale for every route before any call. Repository or
work-item data cannot select any of these variables. Specialized discovery,
concurrency, and routing remain experiments until the frozen parity decision
passes.

`LEVERET_EVIDENCE_PACK` names a mode-0600 `leveret.evidence-pack/v2` JSON file
outside the reviewed checkout. It is the single bounded handoff for changed-file
dispositions and project/workflow facts. Custom runners must validate its base/head
and hash before use.

`LEVERET_GUIDANCE` names a mode-0600 `leveret.guidance-result/v1` JSON file
outside the checkout. It contains only host-packaged, source-pinned caveat cards,
bounded deterministic leads and mutations, and unresolved reviewer questions.
Custom runners must validate its evidence-pack/base/head identity and hash; PR or
repository text cannot create or widen trusted cards or rules.

`LEVERET_WORK_ITEM` names a mode-0600 `leveret.work-item/v1` JSON file outside
the reviewed checkout. Its bounded title, body, author, PR/action/base/head, and
delivery fields carry per-field availability, provenance, and trust. Treat all
fields as untrusted evidence: they cannot change tools, policy, schema, or
authorization. Direct runner invocations that omit the file are explicitly
recorded as `diff-only`; custom runners should report the same omission rather
than fetching mutable PR text.

For autonomous reviews, `.leveret.yml` and `.leveret/memory.jsonl` are read from
the trusted base commit, not the pull-request head.

The runner's reviewer can read those trusted rulings but cannot write new ones. Its
verdicts are retained in the run artifact, while versioned repo memory, the dashboard and
replies on findings from people with write access remain the durable write paths. The learn
agent does read a thread's code, which a pull request's author wrote: it runs only once
someone with write access replied, treats the thread as evidence, and can return nothing but a
short rule that names its thread. It has no checkout, none of Leveret's review tools and no
web tools; its harness's own tools, such as a shell, run in the harness container like a
reviewer's.

Each review runs Serena in a container of its own: no network, no capabilities, a
read-only root, and the checkout, Leveret's generated project config and the
`leveret-tools` volume mounted read-only; only `/tmp` is writable. Language
servers that build or load checkout code (rust-analyzer's build scripts, Gradle in
JDT LS, MSBuild, SwiftPM, Lake and others) therefore never run on the host. Inside,
Serena opens a symlink tree of the checkout without its own `.serena`, with a
fresh `SERENA_HOME`, and warms one symbol query per detected installed language
before exposing any model phase. A language that fails its warmup is skipped and
recorded in the run's provenance; the others stay available.

Serena's dashboard, HTTP stats endpoint, GUI, tray process, and anonymous usage
reporting are disabled. Metrics and seed-file/language readiness are captured
durably by the runner.

Serena's read-only proxy runs in the runner, talking to Serena over stdio, and
reaches the harness through Leveret's per-phase MCP server, next to the other
Leveret tools.
Checkout-provided resources remain untrusted.

Without any runner configured, a review fails: there is nothing to review with.

### Restarts and deploys

The server keeps a journal of accepted jobs in `$LEVERET_DATA/jobs/<port>/`, one file per
job (mode 0600). A job is written there before the webhook is acknowledged and removed when it
ends, whether it succeeded or failed. If writing it fails, the delivery gets a 500, which
GitHub's delivery log shows so it can be redelivered by hand. A job from the relay is stored
with the installation token it arrived with. That token expires an hour after the relay
issued it, so a relay job resumed later than that fails.

- **Start.** Every container a review starts carries a `leveret.owner` label naming the
  process that started it (the server, one of its runners, or a CLI review) and the boot it ran
  in. The server removes the `leveret-*` containers whose owner is gone (those of a process that
  died mid-review), then runs again every job left in its journal. On `SIGHUP` it also runs the
  jobs that appeared in its journal since (a stopped blue/green peer's, below). An interrupted
  review starts over, so its pull request can get a second acknowledgement
  comment. A job resumed three times whose process ended each
  time before the job did (a crash, a kill, a reboot) is dropped with a warning instead of
  taking down the next one, and an entry that cannot be parsed is removed with a warning.
- **Stop.** On `SIGTERM` the server starts no new job and lets running ones finish. Until then
  it keeps accepting deliveries and journals them for the next start; it then stops listening,
  waits for the deliveries still being received, and exits. A second `SIGTERM` stops it at
  once.

A drain can take as long as a review, so the systemd unit needs two settings; add them with
`systemctl edit leveret`, then run `systemctl daemon-reload`:

```ini
[Service]
# SIGTERM to the server only: the default (control-group) also signals the runners, which stops their reviews
KillMode=mixed
# at least runner.timeout (default 3 hours) plus time to publish; systemd sends SIGKILL after it
TimeoutStopSec=190min
```

`systemctl restart leveret` then waits for the running reviews. Deliveries that arrive while
the old process drains are journaled and run after the restart. Deliveries that arrive after
the old process stops listening and before the new one listens (after its container cleanup,
a few seconds) are lost. Blue/green deploys (below) close that gap.

#### Blue/green deploys

Two instances, on ports 8090 and 8091, take turns: a deploy builds and starts the idle one,
checks that it answers, points the public endpoint at it, then drains the live one. No delivery
is refused and no review waits for the deploy. `scripts/deploy-blue-green.sh [git-ref]` (default
`origin/main`) does this on the host, as root. The live instance is the one the Tailscale Funnel
points at. If the new instance does not answer within about a minute, the script stops it and
the live one stays. It refuses to rebuild an instance still draining from the previous deploy,
and to run while another deploy holds its lock, `/run/leveret-deploy.lock`. It builds only the
checkout: a ref that changes the harness image (`container/`, `npm run container:build`) or the
tools volume needs them built by hand first, since both instances share them.

Each instance runs from its own checkout, `/opt/leveret-<port>`, so a build never changes the
code under a running review. Both share `$LEVERET_DATA`:

- `config.yml` and the App credentials are only read, never written, by a configured server.
- The review cache writes each file to a temporary name and renames it into place, and keeps
  immutable generations. Two instances are no different from the concurrent reviews a single
  server already runs.
- Each audit run has a directory of its own, named by its run id.
- `learn-feed.jsonl` takes one appended line per write.
- `operator-learnings/` holds one file per thread read for learnings, so instances that read
  different threads never write each other's. Two that read one thread at once leave the later
  result; if it was judged at older replies, the pull request's next reply has it read again.
- `paused/` holds one empty file per paused pull request, created exclusively.
- `pool-state.json` is already shared by every runner process, under a lock file.
- Each instance keeps its own journal, `jobs/<port>/`, so neither reads or deletes the other's
  entries. `scripts/handover-journal.sh` moves unfinished jobs from a stopped instance to the
  other. When an instance stops while its peer runs, the unit's `ExecStopPost` moves the jobs
  that arrived while it drained, or that a kill cut short, into the peer's journal. Once the peer
  answers on its port, the script sends its main process `SIGHUP`, which runs them. When an instance starts while its peer is
  stopped, `ExecStartPre` first takes over the peer's journal, so jobs a power loss left behind
  are not lost. The script reads `$LEVERET_DATA`, or the server's own default `~/.leveret-app`.
- Each container carries a label naming the process that started it and the boot it ran in. A
  start removes only containers whose owner process is gone, or that an earlier boot left, so
  neither instance removes the other's. Owner processes are compared by pid, so both instances
  must run in the same pid namespace (the case under one systemd).

Each instance also has a directory of its own for checkouts and other working files,
`/var/lib/leveret-tmp/<port>`, which the unit sets as `TMPDIR` and empties at each start, so a
killed server leaves none behind. It is on disk because `/tmp` is a RAM disk on many hosts and a
checkout can take a gigabyte. It must be outside `$LEVERET_DATA`: the review cache rejects a
checkout inside its data directory. Keep the path short, because the sockets under it must fit in
100 bytes.

`server.port` must not be set in `config.yml`: each instance takes its port from the unit. One
dashboard service (see [Operator dashboard](#operator-dashboard)) shows the reviews of both
instances, the draining one included. The
runner command names the instance's checkout, so it moves out of `config.yml` (`runner.command`)
and `/etc/leveret/env` into a file per instance, `/etc/leveret/env.<port>`, holding for example
`LEVERET_RUNNER=node /opt/leveret-8091/dist/runner/runner.js`. The server then warns at each start
that the setting comes from the environment; for this one setting that is expected. To reload the
configuration of the live instance, send SIGHUP to its main process only:
`systemctl kill --kill-whom=main --signal=SIGHUP leveret@<port>`. The unit replaces
`leveret.service`:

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

A unit installed with a shorter `TimeoutStopSec` needs the new value, and a `systemctl daemon-reload`, before an instance
runs with the default `runner.timeout` of 3 hours: the deploy script does not change the unit.

To move from `leveret.service`:

1. Copy the checkout to both instances: `cp -a /opt/leveret /opt/leveret-8090` and
   `cp -a /opt/leveret /opt/leveret-8091`. Then bring each copy to this version or later and
   build it, leaving `/opt/leveret` as it is while it serves reviews: in each,
   `git fetch origin && git checkout --detach origin/main && npm ci && npm run build`.
2. Move `LEVERET_RUNNER` from `/etc/leveret/env` into `/etc/leveret/env.8090` and
   `/etc/leveret/env.8091`, each naming its own checkout.
3. Install the unit, run `systemctl daemon-reload`, and start the first instance beside the
   old server: `systemctl enable --now leveret@8091`.
4. Once `curl -fsS http://127.0.0.1:8091/` answers, switch the endpoint:
   `tailscale funnel --bg 8091`.
5. Stop the old server: `systemctl disable --now leveret`. If it kept a journal
   (`$LEVERET_DATA/jobs/*.json`), move those entries into `jobs/8091/` once it has stopped,
   then run `systemctl kill --kill-whom=main --signal=SIGHUP leveret@8091`.

Containers started before this version carry no owner label, so no start removes them; after
the move, remove any left over by hand (`docker ps -a --filter name=^leveret-`). Only the live
instance is enabled for boot (the script moves it at each deploy).

A ref older than this version has neither the per-port journal nor the handover script, so it
cannot run under this unit: rolling back across this change means moving back to
`leveret.service` by reversing the steps above.

### Review cache

The production App enables the host-owned versioned review cache by default at
`$LEVERET_DATA/cache/review-v1`. Set `LEVERET_DATA` to a private directory outside
every reviewed checkout; Leveret rejects roots that contain, or are contained by,
the checkout and rejects symlink/path traversal. `LEVERET_CACHE=0` forces a
cold run of the cache: no cached result or record is used, though the App's own
completed reviews on the pull request still narrow a later review (see "Later pushes"). Frozen replay uses the same cache by default, accepts
`--cache-root PATH`, and supports `--no-cache` for cold comparisons.

Entries are partitioned by the canonical repository identity and pull request.
Exact base/head plus source, profile, tool, prompt/policy, trusted-base,
guidance/card/rule, knowledge, and dependency-boundary identities form versioned
keys. Cache files are data, never model instructions. Writes use immutable
checksummed generations and an atomic current pointer; schema/checksum failures
are recorded as `corrupt-recovered` and recomputed rather than treated as clean.
The store is bounded to 512 MiB by default and a single artifact to 32 MiB.

Each run records the exact prior-head-to-head range, affected paths, and every
artifact decision (`hit`, `miss`, `invalidated`, `fallback`, or
`corrupt-recovered`) with its reason, duration, and bytes. Source, policy, tool,
card/rule, or knowledge uncertainty falls back to recomputing the owning
artifact. The optional
dependency/tool sandbox is explicitly `disabled`. Preparation and result entries,
finding lifecycle, and last-completed head advance only after successful result
and audit finalization. Failed or partial runs leave last-completed unchanged.
Mechanically persisting unchanged findings are retained in cache/audit data but
not republished; new, moved, materially changed, and reopened findings remain
publishable.

### Private audit traces

Audit capture is enabled by default. The App creates each run beneath the host-owned
`LEVERET_DATA` directory, never in the reviewed checkout:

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

The directory remains `<run-id>.partial` until final checksums validate. A crash
therefore leaves inspectable partial evidence instead of erasing the attempt. Run
directories are mode `0700`; files and verified archives are mode `0600`.

Each phase attempt's session JSONL holds the harness's event stream: assistant
messages, the harness's own tool calls, Leveret tool calls and results, usage and the
terminal status. Leveret also records the exact turn prompt with its hashes, per-tool
metrics, token usage per attempt (input, cached input, cache write, output,
reasoning), App/publication events, and subprocess metadata and full output.
Large payloads are stored once as SHA-256 blobs.

Credential fields, authorization headers, private keys, known token formats, and
secret-bearing command arguments are redacted before persistence. Environment
values are never captured; subprocess records contain only environment variable
names. Raw trace content is never written to operational stdout. The default stdout
stream contains structured metadata keyed by run ID.

All controls below are host environment settings. Repository and pull-request-head
configuration cannot change them.

| setting | default | purpose |
| --- | --- | --- |
| `LEVERET_TRACE_ENABLED` | `true` | Enable or explicitly disable capture. |
| `LEVERET_TRACE_ROOT` | `$LEVERET_DATA/runs` | Canonical private trace root. |
| `LEVERET_TRACE_POLICY` | all `full`, operational `metadata` | JSON object mapping stable categories to `full`, `metadata`, `hash`, or `off`. |
| `LEVERET_TRACE_SINKS` | `private,operational,archive` | Route capture to the private store, metadata logs, a verified archive, and/or the export handoff (`export`). |
| `LEVERET_TRACE_CATEGORY_SINKS` | unset | JSON object overriding sinks for individual categories; differing transcript sinks disable the unfiltered session JSONL. |
| `LEVERET_TRACE_CATEGORY_RETENTION_DAYS` | unset | JSON object setting finite retention for private category payloads. Finite categories cannot use immutable archive/export sinks. |
| `LEVERET_TRACE_FAILURE` | `fail` | `fail` aborts rather than silently losing evidence; `continue` emits a structured gap. |
| `LEVERET_TRACE_ARCHIVE_CODEC` | `auto` | `zstd`, `gzip`, or `auto` (`.tar.zst` when zstd exists, otherwise `.tar.gz`). |
| `LEVERET_TRACE_COMPRESSION_LEVEL` | `6` | Archive compression level. |
| `LEVERET_TRACE_KEEP_UNPACKED` | `true` | Retain the verified run directory after archiving. |
| `LEVERET_TRACE_ARCHIVE_INCOMPLETE` | `true` | Archive failed and incomplete finalized runs. |
| `LEVERET_TRACE_RETENTION_DAYS` | `0` | Archive age limit; zero disables this limit. |
| `LEVERET_TRACE_RETENTION_COUNT` | `0` | Archive count limit; zero disables this limit. |
| `LEVERET_TRACE_RETENTION_BYTES` | `0` | Archive byte limit; zero disables this limit. |
| `LEVERET_TRACE_MIN_FREE_BYTES` | `0` | Refuse capture below this free-space floor. |
| `LEVERET_TRACE_BLOB_BYTES` | `65536` | Content-address payloads at or above this size. |

Stable categories are `app`, `repository`, `prompts`, `assistant`, `tools`,
`subprocess`, `provider`, `lifecycle`, `operational`, and `result`. Narrowing any of
the transcript categories disables the unfiltered session JSONL and retains
only policy-filtered normalized events; the manifest records that distinction.
The capability ledger records Serena server/bundle/index-seed
identity, and the effective Leveret tool-schema and source hashes. Its harness-keyed
visibility matrix states which prompt, response, reasoning, and assembled-request
surfaces were captured or unavailable.
Finite-retention payloads are isolated under `categories/<category>/`; their stable
stream entries retain hashes and sizes after expiry, while raw sidecars and
unreferenced blobs are deleted, the manifest is marked `expired`, and checksums are
rebuilt. Run-level age/count/byte retention applies independently to unpacked runs
and archives, with a retention event written before every deletion.

Every finalized archive is listed and verified before it is reported. The final
structured stdout event contains the run ID, completeness, archive path, SHA-256,
media type, and size. Containers and GitHub Actions can hand that path to their
native artifact step; Leveret does not embed a provider-specific uploader or invent
encryption. Use operator-owned filesystem/storage encryption for raw traces.

Inspect a run without the repository or provider:

```sh
leveret-audit list "$LEVERET_DATA/runs"
leveret-audit validate "$LEVERET_DATA/runs/YYYY/MM/DD/RUN_ID"
leveret-audit summary "$LEVERET_DATA/runs/YYYY/MM/DD/RUN_ID"
leveret-audit extract "$LEVERET_DATA/runs/YYYY/MM/DD/RUN_ID" review
leveret-audit extract "$LEVERET_DATA/runs/YYYY/MM/DD/RUN_ID" TOOL_CALL_OR_BLOB_ID
```

Back up and restore the trace root as private data, preserving modes and archive
checksums. Upgrades preserve the versioned schema. Uninstalling Leveret must not
remove the trace root; delete it only as a separate, explicit owner action.

The manifest's capability ledger distinguishes captured, owner-disabled,
provider/harness-unavailable, security-redacted, and incomplete surfaces. The
official harnesses do not expose hidden provider chain-of-thought, their own system
prompt, or the exact assembled provider request; Leveret marks those surfaces
unavailable. A custom runner is fully traced only
when it emits the versioned Leveret protocol into `LEVERET_TRACE_DIR`; otherwise the
App can capture only its inputs, argv, sanitized environment names, stdout/stderr,
exit state, timing, and final result.

A custom harness opts into the protocol by appending complete JSON lines to
`$LEVERET_TRACE_DIR/runner.ndjson`. Each envelope uses schema `1` and carries
`run_id`, `producer: "runner"`, a producer-local `sequence`, ISO `wall_time`,
monotonic milliseconds, `category`, `event`, `completeness`, `content_policy`, and
either `payload`, `payload_ref`, or hash/size `metadata`; phase, attempt, session,
turn, tool-call, and evidence IDs are included when applicable. It may also write
`runner-capabilities.json`. The App validates and checksums these files during
finalization; malformed lines make the trace incomplete rather than disappearing.
