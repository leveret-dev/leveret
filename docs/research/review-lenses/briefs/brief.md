# Review target (shared by every pass)

- Repository: oh-my-pi (Bun/TypeScript monorepo), PR can1357/oh-my-pi#15730
  "perf(mnemopi): keep decoded memory embeddings between recalls".
- Checkout (read-only): `/tmp/claude-0/-root-git-leveret/4181ce68-c09e-4c36-8160-aa6101022445/scratchpad/omp-15730`,
  branch `pr` = head `69a6cd7bbb57124377002a3f76e8190ba339d349`.
- Scope (full round): `git diff base...pr` where `base` = `25d68fa8e0f4bab63070cd3dd821127775532bbe`
  (the PR is stacked on #15729, whose head is `base`; review only this PR's 4 commits: `git log base..pr`).
  7 files, +201/-30, core: `packages/mnemopi/src/core/beam/embedding-cache.ts` (new), `recall.ts`,
  `helpers.ts`, `store.ts`, `consolidate.ts`, `packages/mnemopi/test/embedding-cache.test.ts`, CHANGELOG.
- Spec / problem statement: the PR body as it stood at this head, in
  `/tmp/claude-0/-root-git-leveret/4181ce68-c09e-4c36-8160-aa6101022445/scratchpad/body-1015-1944.md`.
  Treat its claims as the contract.
- Project rules: `AGENTS.md` and `CONTRIBUTING.md` at the checkout root.
- Find related code by searching (for example `grep -rn "memory_embeddings" packages/mnemopi/src packages/coding-agent/src`).

## Running things

- Dependencies are installed. Targeted tests work: `cd packages/mnemopi && bun test test/embedding-cache.test.ts`.
  Running tests is optional; never run the full suite.
- The checkout is read-only. For any mutation, probe or scratch script, make a private copy first:
  `cp -a <checkout> /tmp/claude-0/-root-git-leveret/4181ce68-c09e-4c36-8160-aa6101022445/scratchpad/work-<your-pass>`
  and work only there.

## Rules for this blind replay

- This is a historical replay. Do NOT use any other checkout of oh-my-pi
  (for example `/root/git/oh-my-pi` or anything on other hosts), and do not read anything under
  `/root/git/ai-harness-settings/docs/`. Later history must not leak into the review.
- Report findings only; change nothing in the checkout.
- Each finding: severity (High/Medium/Low, or the skill's own scale), `file:line`, what is wrong, the
  concrete scenario, and whether it was probed (you ran something) or code-read.
