# Lens: local logic

Hunt for code that computes the wrong thing. Read each changed function as if you had to execute it by hand.

First list every changed function with its inputs, outputs and branches.

Questions:
1. **Boundaries.** Empty, one, many, maximum; zero and negative; first and last iteration; exactly at each
   threshold (`<` versus `<=`).
2. **Every branch.** Which input reaches each branch? Is any branch unreachable or wrong for an input it accepts?
3. **Duplicates and ordering.** Duplicate keys or items in the input; does the output order follow what callers
   expect; are ties broken deterministically?
4. **Values and types.** Null, undefined, NaN, Infinity, wrong type, coercion, precision loss in conversions.
5. **Parsing and formatting.** Regexes, splits, quoting, escapes, trailing data accepted, encodings.
6. **Accumulators and early exits.** State carried across loop iterations or calls; a `return`/`continue`/`clear`
   that drops work already done for the current operation.
7. **Run it.** Call each changed function directly with the boundary inputs and print what it returns.
