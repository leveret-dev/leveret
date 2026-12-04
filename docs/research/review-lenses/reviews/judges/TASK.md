# Judge task

You are an independent judge of code-review findings. Another reviewer (a different model) claimed each item below is a defect. Nobody has checked them. Many may be wrong, subtly wrong, or true and not worth fixing. Decide for yourself by reading the code; do not trust the claim's wording, its premises, or its line numbers.

Rules: read-only. Do not edit any file except your one output file. Do not open pull requests, issues or comments. Do not search the web for these projects' issues or pull requests. Do not read `/root/.cache`, `/root/git/ai-harness-settings`, `/root/git/leveret`, or other files in the `judge/out` directory. Judge the code exactly as it is in the given directory (a past commit), not the project's current code.

For each claim, name the premise it most depends on (for example: what a value contains, who can reach a path, whether a caller exists, what a library does) and read the code that settles that premise before deciding.

Verdict per claim, one of:
- `real`: the code does what the claim says and the consequence follows.
- `real-minor-misread`: a real defect exists at that place, and the claim gets a detail wrong (say which).
- `wrong`: the claim's mechanism or a premise is false (cite the line that shows it).
- `intended`: the behaviour is as claimed and is a deliberate, documented choice (cite where).
- `unsure`: you could not settle it by reading (say what would).

Also per claim: `worth` = yes or no: would a careful maintainer fix this if told? And `severity` = major, minor or nit.

Output: one tab-separated file, header exactly
`id	verdict	worth	severity	premise	evidence`
one row per claim, every claim present, `evidence` with file:line citations, no tabs or newlines inside cells.

Final reply: counts per verdict and the output path. Nothing else.
