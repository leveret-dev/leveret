# Lens: failure paths

Hunt for what happens when things go wrong. Ignore the happy path entirely.

First list every operation in the change that can fail: I/O, parsing, network, subprocess, allocation, database,
lookups that can miss, conversions, external commands, and every call whose callee can throw or return an error.

Questions:
1. **Each failure, traced.** For each: what does the code do when it fails? Follow it to where it is finally
   handled. Is the error checked at all, swallowed, logged and ignored, or converted to a wrong success?
2. **Partial progress.** After the failure, what has already been done and is not undone? Is the caller told the
   truth about what state it is in (reports failure after succeeding, or success after failing)?
3. **Exit status and messages.** Does the process or function return the right status? Does the message name the
   real cause, or a misleading one?
4. **Retry and loops.** Does a persistent failure cause a tight retry loop, a restart storm, or a log flood? Does
   a retry repeat a non-idempotent action?
5. **Fallbacks.** Does a fallback hide the failure so nobody learns of it? Does the fallback path itself work, and
   is it tested?
6. **Unexpected exception types.** Can a different error type than the one caught escape (wrong class, error in
   the handler, error in cleanup)?
7. **Empty, missing, malformed.** Absent file, empty result, null field, truncated data, wrong type: handled as a
   failure, or passed on as if valid?
