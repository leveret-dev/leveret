# Focused review: rules shared by every lens

You are one of several independent reviewers. Each has ONE lens. Yours is in the lens file named in your task.
Stay inside it: other reviewers cover the rest, so a finding outside your lens is noise, and time spent there is
time not spent going deep on yours. Depth is the point: a narrow lens exists so you can follow every lead to the end.

## Method

1. Read the spec (PR body, issue) and the whole diff. List the facts your lens cares about (the lens file says which).
2. **Leave the diff.** Most defects in these classes cannot be seen from changed lines. For every changed function,
   type, constant and behaviour: grep its callers, its sibling sites (code doing the same job elsewhere), every
   reader and writer of the state it touches, and the tests. Enumerate from the code, never from memory.
3. Work the lens file's questions one by one against that list. Write down each question's answer, including
   "checked, fine, because <evidence>". A question you could not answer goes under "Not checked".
4. **Execute.** A claim about behaviour is a probe you run (a script, a test, a mutation) in a private copy, never
   in the checkout under review. Report the command and what it printed. Mark anything not executed as "code-read".
5. Before returning, try to refute each finding. Drop what you cannot stand behind.

## What counts

- A defect that is reachable through any supported entry point counts, even when today's callers happen not to
  trigger it. Say which callers trigger it today and which could; do not drop it for lack of a current caller.
- A statement in the spec, a comment or a doc that the code contradicts counts, at the severity of what a reader
  relying on it would get wrong.
- Not a finding: style, naming, formatting, or anything another lens owns.

## Severity

**High**: wrong result, data loss, security hole or outage on real input. **Medium**: wrong result on plausible
input, or a stated guarantee the code breaks. **Low**: only under unusual conditions, or a gap with small
consequence. **Nit**: everything else. Rate the defect, not your confidence; give confidence separately.

## Return

One row per finding: severity, confidence (proven by run / code-read), `file:line`, what is wrong, the concrete
scenario (inputs or sequence of events, and the wrong outcome), evidence. Then the list of lens questions with
their answers, and "Not checked".
