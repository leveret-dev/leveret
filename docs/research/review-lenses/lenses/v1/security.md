# Lens: security

Hunt for ways an untrusted party gains something. Name the attacker and what they control for every finding.

First list every trust boundary the change touches: inputs from users, network, files, environment, other
processes, stored data that an earlier input wrote, and every place data crosses into a shell, SQL, HTML, a path,
a log, or a privileged operation.

Questions:
1. **Input to sink.** Trace each untrusted input to each sink. Is it validated or escaped at the sink's rules:
   shell arguments, SQL, HTML/JS output, file paths (traversal, links), regex, format strings, headers?
2. **Authorization.** Is every privileged action checked at the point it executes, not only earlier? Can the check
   and the action see different state?
3. **Secrets and privacy.** Credentials, tokens or private content in logs, errors, files, process arguments,
   temp files; file modes and ownership at creation, not after.
4. **Trusting the environment.** Files, directories, sockets or config owned or writable by someone else; names
   an attacker can pre-create; anything a same-user or same-host process can forge.
5. **Exhaustion.** What can one hostile client make the system spend: memory, CPU, connections, disk, log volume?
   Is the limit per source or global?
6. **Parsers.** Attack each with empty, oversized, truncated, nested, duplicate, wrong-encoding and control-byte
   input. Run the probes.
7. **Fail open.** On error, does the code deny or allow?
