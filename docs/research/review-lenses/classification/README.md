# Classification data

How earlier review findings were sorted by root cause. The first lens split was drawn from these classes.

| File | What it holds |
|---|---|
| [`TAXONOMY.md`](TAXONOMY.md) | The classes, how they were derived, and the counts per class. |
| [`labels.txt`](labels.txt) | The class codes, one per line. |
| [`JUDGE.md`](JUDGE.md) | The task given to the model that classified and judged the bot findings: the class definitions and the verdict rules. |
| [`pool.tsv`](pool.tsv) | The 300 issues of the earlier multi-model review study, rounds R2 to R12. |
| [`coderabbit-labels.tsv`](coderabbit-labels.tsv) | The class given to each of 2,027 CodeRabbit review comments. |

## `pool.tsv`

One row per issue that at least one reviewing model reported in the earlier study and that three judges ruled
on. Rounds R2 to R5 are pull requests of logicog/RTLPlayground, R6 to R9 of can1357/oh-my-pi, and R10 to R12 of
pfBlockerNG/pfBlockerNG. R7 and R11 are the two rounds the lens experiments replay.

| Column | Meaning |
|---|---|
| `round` | The review round, R2 to R12. |
| `issue` | The issue's number within its round. |
| `verdict` | The verdict two of the three judges agreed on. `confirmed`: a real defect worth fixing (207). `valid_declined`: real, not worth a fix (74). `false_positive`: not a defect (7). `unadjudicated`: no two judges agreed (12). |
| `severity` | `major`, `minor` or `nit`: the median of the agreeing judges. |
| `reports` | How many of the reviewing models reported it. |
| `title` | One line describing the issue. |
| `location` | File and lines, relative to the reviewed repository. |

## `coderabbit-labels.tsv`

One row per review comment that CodeRabbit posted on pull requests of nineteen repositories. Only the labels are
published here, not the comments: one of the repositories was public then and has since been deleted. The numbers 40 to 47 are
not used.

| Column | Meaning |
|---|---|
| `finding` | Running number of the comment in the collected set. |
| `class` | The root-cause class, one of the codes in `labels.txt`. |
| `scope` | `L`: the defect is visible in the changed lines alone. `X`: seeing it needs code outside the change, or knowledge of the runtime, the platform or another component. |
| `outcome` | `acc`: the author accepted or fixed it. `rej`: the author declined it, or it was wrong. `unk`: not known. |
