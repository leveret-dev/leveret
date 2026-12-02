# Lens: contracts and interactions between parts

Hunt for places where two pieces of code, or the code and its platform, disagree. These defects are invisible in
the diff: you find them only by reading the other side.

First list every boundary the change crosses: functions it calls and is called by, sibling implementations of the
same job, shared constants and formats, config keys, the language runtime, libraries, the OS, protocols, and
other components that consume its output.

Questions:
1. **Callers and consumers.** For each changed behaviour, return value, order, format or default: read every
   caller and consumer. Which of them relied on the old behaviour (ordering, exactness, timing, a side effect)?
2. **Sibling sites.** Where else is the same job done (grep for the same table, key, format, helper)? Was each
   sibling updated, or does it now behave differently from this path?
3. **Coupled values.** Constants, limits or assumptions that must stay in step with one defined elsewhere: is the
   link enforced, or only a comment?
4. **Library, runtime and tool contracts.** For each API used: read its documented contract (or its source). Is it
   used as specified: argument meaning, return on edge cases, thread and lifetime rules, version differences, known
   pitfalls of this language or runtime? Does a project rule prescribe a different API?
5. **Protocols and formats.** Does the output conform to the standard it claims (HTTP, DNS, JSON, SQL, POSIX)?
6. **Platforms and environments.** Every supported OS, shell, runtime version and filesystem: path handling,
   open-file semantics, case sensitivity, available commands. Install, upgrade and first-run order.
7. **Configuration interplay.** Which other settings or features change what this code sees? Try the non-default
   combinations.
8. **The other direction.** What does an unrelated component's ordinary activity do to this code?
