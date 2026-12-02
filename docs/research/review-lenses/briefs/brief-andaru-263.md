# Review target (shared by every lens)

- Repository: Andaru, a Free Software immutable Linux firewall (Go engine and tools, a TypeScript/React web UI
  under `web/`, shell scripts, systemd units). PR andaru-project/andaru#263 adds native WireGuard VPN with systemd-networkd rendering, status and export APIs, and a web UI screen.
- Checkout (read-only): `/tmp/claude-0/-root-git-leveret/4181ce68-c09e-4c36-8160-aa6101022445/scratchpad/andaru-263`. It has two commits and no remote: branch `base` is the tree the PR
  started from, branch `pr` (checked out) is the PR as reviewed. The change under review is
  `git diff base pr` (62 files, +6,319 -91). Commit messages and history were removed on purpose.
- **Scope: the whole diff**: Go, TypeScript, tests, schemas, OpenAPI, scripts, units, man pages and docs. Read
  anything else in the checkout whenever your lens needs the other side of an interaction.
- Spec: the PR body as it stood when the PR was reviewed, in `/tmp/claude-0/-root-git-leveret/4181ce68-c09e-4c36-8160-aa6101022445/scratchpad/andaru-263-body.md`. It links no issue.
- Project rules: there is no `AGENTS.md`. Rules live in `README.md`, `docs/dev/`, `.github/` (workflows show
  the gates CI runs) and in the conventions of the surrounding code.
- Runtime: the engine runs as a systemd service on the Andaru Linux image; tests run on Linux and in CI.

## Running things

Running is optional. If you do: work only in a private copy
(`cp -a <checkout> /tmp/claude-0/-root-git-leveret/4181ce68-c09e-4c36-8160-aa6101022445/scratchpad/work-263-<your-lens>`), run single packages or files
(`GOPROXY=off go test ./internal/<pkg>/ -run <Name>`; it may fail if a module is not in the local cache, and
that is not a finding), never the whole suite, bind only loopback, change no system state, and delete the copy
when done.

## Rules for this blind replay

- This is a historical replay. Do not read any other checkout of Andaru
  on this or any other host, nothing under `/root/git/ai-harness-settings/docs/`, nothing under `/root/.cache`,
  no memory files, and nothing else in the scratchpad directory except the files named in your task. Later
  history must not leak into the review.
- For the same reason, do not open this project's own repository, pull requests, issues or reviews online.
  Other online sources (third-party code and documentation) are fine.
- Report candidates only; change nothing in the checkout.
