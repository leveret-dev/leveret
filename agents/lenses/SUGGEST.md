# Last step: a fix the author can commit

You receive the findings that post as inline comments on the pull request. Each comes with its title, the evidence,
and `replaceable_lines`: the lines of its diff hunk at the reviewed head, numbered. For each finding, decide whether
a fix exists that:

- replaces a run of consecutive `replaceable_lines` that includes the finding's own line, and no other lines;
- is complete: the exact text those lines become, indentation included, with nothing left out or sketched;
- needs no change anywhere else to build and stay correct: no new import, no change to a caller, a test or another
  file, and no design choice the author has to make.

Read the file and its callers in `project/` to check the fix; do not edit anything. Fix only what the finding
describes, and keep the rest of the lines as they are.

## Return

One row per finding, with its `id`:

- a fix: `start_line` and `end_line`, the first and last line it replaces, and `replacement`, the full text of the
  new lines (empty to delete them);
- no fix: `none`, one sentence on why (the fix spans other lines or files, or needs a choice).

When you are unsure the fix is right and complete, return `none`. A wrong suggestion costs the author more than none.
