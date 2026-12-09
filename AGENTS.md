# Leveret — agent notes

## Code Review Rules

Every review bot (Codex reads this section natively) applies these rules to a pull request:

- **Do not review:** `**/*.md` (including `docs/**` and `DESIGN.md`),
  benchmark fixtures and results (`bench/results/**`, `bench/work-items/**`, `bench/*.json`),
  `package-lock.json`, `inspect/gradle/wrapper/**`, and generated output (`dist/**`,
  `**/build/**`).
- **Read docs on demand only:** open `README.md` or `DESIGN.md` only when a changed line
  depends on a documented contract; never comment on documentation outside the diff.
- **Focus** on `src/**`, `test/**`, `tests/shell/**`, `inspect/**` (Kotlin), `bench/*.mts`,
  and `scripts/**`:
  - **Correctness:** unhandled edge cases, null/type errors, off-by-one errors, races,
    resource leaks, unhandled promise rejections, and broken control flow.
  - **Security:** the reviewed checkout is hostile input. Flag path traversal, command
    injection, unescaped shell arguments, webhook signature or token-scope gaps, and any
    path that lets the reviewed checkout's settings, hooks, skills, or context extend the
    runner session.
  - **Privacy invariants:** the engine layer never calls an LLM; provider credentials and
    reviewed-checkout content never reach Leveret-operated infrastructure; raw content
    never enters default stdout.
  - **Test integrity:** tests assert observable behavior and fail on regression; flag
    coverage theater and vacuous assertions.
  - **Shell:** scripts are POSIX `sh`; flag bash-isms.
  - **Noise:** do not flag formatting, whitespace, import order, or style choices.

## Pull Requests and Merging

- **Direct to `main`:** documentation-only and dev-only changes (such as `**/*.md`, `docs/**`,
  `AGENTS.md`, and research notes) do not need a pull request; push them straight to `main`
  (from a linked worktree, then fast-forward the primary checkout).
- **Request Leveret on demand.** Once CI is green, post a top-level comment containing only
  `@leveret-ai review`. Check the reviewed commit and triage findings like Codex findings.
- **Merge PRs when ready:** squash-merge pull requests automatically as soon as they are ready.
  A PR is ready when CI is green, `pr-review-round` has been run and recorded, at least Codex
  (and preferably CodeRabbit as well) has reviewed the current head, and all valid findings
  have been addressed.
