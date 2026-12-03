> Pre-walk by a quick scout. Not complete, possibly wrong, and no limit on where the reviewer looks.

`src/usr/local/pkg/pfblockerng/pfb_unbound.py:7387` — `operate` owns the module-side transitions and writes to qstate, reply and cache APIs.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:327-418` — Query state, forwarded wire, projected response, replacement and reply callback converge here.
`src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:154-288` — Question and RRset projections, ordered section counts, TTLs and replacement storage.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:7286-7386` — SafeSearch fallback and restart producer, including what state the post-resolution pass expects.
`src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py:131-338` — Text names, compression, RDATA expansion and wire round trips.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py:47-148` — Callback registration, source response fields and report publication.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:267-294` — Observer report validation and reconstruction into qstate and DnsMsg.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:3835-3947` — Consumers of the reconstructed reply and EDNS and client metadata.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:3480` — Reply-derived logging and statistics.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:2546-2607` — Upstream outcome and EDE classification.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:2896-3176` — Persistent statistics, transactions, queued writes and batching.
`src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:95-115` — Callback registry and cache API semantics.
`src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:326-365` — Query metadata and the arguments passed to reply and query-response callbacks.
`src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:428-485` — Installation, import failure restoration and process-global callback cleanup.
`stubs/python/unboundmodule.py` — Local reference for module-facing objects, constants and callback interfaces.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:420-503` — Observer socket ownership, replacement and cleanup, plus listener and task registries.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:505-666` — Client and in-flight accounting, upstream reply matching and persistent TCP state.
`src/usr/local/pkg/pfblockerng/dns_proxy/proxyv2.py:12` — Address and transport encoding seen by the upstream.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:670-765` — Startup ordering, optional configuration and shutdown.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfsense_dot.py:35-125` — XML to active TLS state, certificate references and chain materialization.
`src/usr/local/pkg/pfblockerng/pfblockerng.inc:3977-4151` — Service argument generation, process restart, health observations and uninstall.
`src/usr/local/pkg/pfblockerng/pfblockerng.inc:12194-12519` — Saved settings, runtime predicate, listener move, ACL derivation and observer selection.
`src/usr/local/pkg/pfblockerng/pfblockerng.inc:12520-12751` — Module placement and teardown around the shared Unbound filesystem.
`src/usr/local/pkg/pfblockerng/pfblockerng.inc:13341` — Reload, cache and module application coordination.
`src/usr/local/pkg/pfblockerng/pfblockerng.inc:11667-12025` — Manifest and INI producers for current DNSBL state.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:790-919` — Building and swapping DNSBL state from the published generation.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:1133` — Control commands and acknowledgments as another path for runtime state changes.
`src/usr/local/www/pfblockerng/pfblockerng_dnsbl.php` — Operator-facing settings write path.
`src/usr/local/pkg/pfblockerng/pfblockerng_apply.inc` — Apply sequencing across saved settings, resolver and proxy service.
`tests/dns_proxy/test_integration_unbound.py` — Actual Unbound, concurrent clients, and observer behavior across cached and live replies.
`tests/dns_proxy/test_upstream_observer.py` — Paired sender and receiver fixtures, malformed records and socket lifecycle.
`tests/dns_proxy/test_unbound_shim.py` — Representations, callback state and global restoration coverage.
`tests/dns_proxy/test_safesearch.py` — Chase inputs, target blocks, fallback and restart transitions.
`tests/dns_proxy/test_dnswire.py` and `tests/dns_proxy/test_hostile.py` — Wire fidelity and recovery cases.
`tests/dns_proxy/test_connection_limits.py` and `tests/dns_proxy/test_frontend_e2e.py` — Accounting, transport and response flows.
`tests/dns_proxy/test_dot.py` and `tests/dns_proxy/test_privilege_drop.py` — Configuration projection and ownership at startup.
`tests/dns_proxy/test_unbound_clause_shape.py` — Shared upstream configuration fixture and resulting port ownership.
`tests/php/DnsProxyResolverMoveTest.php` and `tests/php/DnsProxyReloadRestartTest.php` — Resolver transition and process refresh coverage.
`tests/php/DnsProxySettingsSaveTest.php` and `tests/php/DnsProxyModuleGatingTest.php` — Stored settings and generated runtime selection coverage.
`AGENTS.md`, `CONTRIBUTING.md`, and `.agents/context/lang-python.md` — Project rules and Python runtime context.
