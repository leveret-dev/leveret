> Pre-walk by a quick scout. Not complete, possibly wrong, and no limit on where the reviewer looks.

Lens: ui-behaviour. Verdict: the lens does not apply to the Python part of PR #3517. No screen, form, view or interactive command-line dialogue exists in scope. Stop here unless the lead wants the operator-facing text reviewed as a side check.

Checked: `src/usr/local/pkg/pfblockerng/dns_proxy/` (6 files, grep for argparse, input(, getpass, isatty, tty, stdin, prompt, dialog, template, html, http, gettext). Only hits:

- `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:670-705` (`parse_args`): non-interactive argparse flags with help strings. Not a dialogue. Only operator-facing text in scope; a reviewer may skim help strings against actual defaults (`--port` 53, `--upstream` 127.0.0.1:5353, `--timeout` 5.0, `--module-dir` /var/unbound).
- `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:769`: top-level `print(f"pfb_dns_proxy: {exc}", file=sys.stderr)`. One error line on exit; no prompt.
- `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:80`: `log_err` writes to `sys.__stderr__`. Log output, not UI.
- `src/usr/local/pkg/pfblockerng/dns_proxy/pfsense_dot.py:91`: password callback that deliberately refuses terminal prompts (daemon cannot answer). Relevant only to "no input dialogue" claim, which holds.
- `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:46`: docstring states no passphrase prompt and no self-signed fallback.

Not checked: UI parts of the PR (PHP, rc, GUI pages) are out of this scope. The `tests/dns_proxy/` tree was not searched for UI assertions, since it does not operate a view.

Possible defect, one line: none found on the UI lens.
