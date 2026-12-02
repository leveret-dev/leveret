# Review target (shared by every lens)

- Repository: pfBlockerNG (a pfSense package; PHP, Python, shell), PR pfBlockerNG/pfBlockerNG#3517, which adds
  an experimental DNS proxy that runs ahead of Unbound.
- Checkout (read-only): `/tmp/claude-0/-root-git-leveret/4181ce68-c09e-4c36-8160-aa6101022445/scratchpad/pfb-3517`,
  branch `pr` = head `8ce115ea7e36968faba216c9769fa5c4b268c29b`. It is a single-commit snapshot with no history
  and no remote.
- **Scope: the Python part of the PR.** Every file under these two directories is new in this PR, so review each
  file whole (there is no diff to read):
  - `src/usr/local/pkg/pfblockerng/dns_proxy/` (6 files, about 1,870 lines)
  - `tests/dns_proxy/` (19 files, about 5,360 lines)
  The PHP, rc and UI parts of the PR are out of scope, but read them (and anything else in the checkout, for
  example `src/usr/local/pkg/pfblockerng/pfb_unbound.py`, which the proxy drives unchanged) whenever your lens
  needs the other side of an interaction.
- Spec: the PR body as it stood at this head, in
  `/tmp/claude-0/-root-git-leveret/4181ce68-c09e-4c36-8160-aa6101022445/scratchpad/pfb-body.md`, and the issues it
  refers to, as they stood then, in
  `/tmp/claude-0/-root-git-leveret/4181ce68-c09e-4c36-8160-aa6101022445/scratchpad/pfb-issues.md`.
- Project rules: `AGENTS.md`, `CONTRIBUTING.md` and `.agents/` at the checkout root.
- Runtime: the proxy runs on pfSense (FreeBSD) under the Python that pfSense ships; tests run on Linux and in CI.

## Running things

Running is optional. If you do: work only in a private copy
(`cp -a <checkout> /tmp/claude-0/-root-git-leveret/4181ce68-c09e-4c36-8160-aa6101022445/scratchpad/work-<your-lens>`),
run single test files (`python3 -m pytest tests/dns_proxy/<file> -q`), never the project's gates or the whole
suite, bind only loopback, and delete the copy when done.

## Rules for this blind replay

- This is a historical replay. Do not read any other checkout of
  pfBlockerNG on this or any other host (for example `/root/git/pfBlockerNG`), nothing under
  `/root/git/ai-harness-settings/docs/`, nothing under `/root/.cache`, no memory files, and nothing else in the
  scratchpad directory except the files named in your task. Later history must not leak into the review.
- For the same reason, do not open this project's own repository, pull requests, issues or reviews online.
  Other online sources (third-party code and documentation) are fine.
- Report candidates only; change nothing in the checkout.
