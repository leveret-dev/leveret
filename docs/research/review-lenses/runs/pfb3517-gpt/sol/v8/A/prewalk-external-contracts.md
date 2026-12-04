> Pre-walk by a quick scout. Not complete, possibly wrong, and no limit on where the reviewer looks.

`src/usr/local/pkg/pfblockerng/pfblockerng.inc:12385` — actual Unbound configuration, PROXY acceptance, access control, and Resolver move/restore sequence.
`src/usr/local/pkg/pfblockerng/pfblockerng.inc:4027` — generated FreeBSD daemon invocation, arguments, inherited descriptors, pidfiles, and TERM handling.
`src/usr/local/pkg/pfblockerng/pfb_python.sh` — appliance interpreter discovery and invocation.
`docs/misc/pfSense_versions.md` — supported appliance versions for selecting the FreeBSD, Unbound, and pfSense contracts.
`pyproject.toml:4` — appliance Python minor and development/test dependencies.
`scripts/check_appliance_python.py` — appliance Python compatibility gate and its discovery rules.
`.github/workflows/test.yml:130` — Linux Python test setup; compare its runtime and dependencies to the appliance.
`.agents/context/lang-python.md` — stdlib and Unbound loader constraints, plus development stub locations.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:104` — standard error descriptor setup, module boot, account lookup and privilege drop, numeric endpoints, socket bind options.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:245` — EDNS reply construction, generated errors/answers, observer JSON schema.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:327` — generated versus relayed DNS replies, Unbound event results, and CNAME follow-up queries.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:433` — AF_UNIX datagram setup, filesystem permissions, asyncio task/transport lifecycle, TLS listener registration and stream framing.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:557` — UDP peer/transport metadata and errors, upstream datagram and TCP stream contracts.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:670` — CLI endpoint defaults, pre-bind setup, signal handlers and shutdown.
`src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py:131` — DNS presentation escaping, label limits, compression and RDATA expansion.
`src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py:264` — DNS section counts, message encoding, and presentation-format RR conversion.
`src/usr/local/pkg/pfblockerng/dns_proxy/proxyv2.py:12` — HAProxy PROXY v2 family/protocol and packed address layout.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfsense_dot.py:39` — pfSense config.xml cert/CA references, encoding, PEM chain assembly, and SSL certificate loading.
`src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:95` — Unbound registration, cache shims, SWIG-style RRset layout and synthetic responses.
`src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:319` — callback argument/state emulation and Python loader injection/restoration.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py:47` — actual Unbound loader hooks, forwarded response objects, and AF_UNIX datagram producer.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:1526` — existing module's initialization, dependencies, and registration expectations.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:3835` — consumer of reply callbacks, query-response objects, and deinitialization API.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:7387` — consumer of the shim's event and state constants.
`stubs/python/unboundmodule.py` — development model of Unbound names and signatures to cross-check against the runtime API.
`src/usr/local/pkg/pfblockerng/pfblockerng.sh:414` — chroot staging layout for the observer and sibling Python module files.
`src/usr/local/pkg/pfblockerng/pfblockerng_install.inc:780` — service installation/upgrade ordering and saved-state restart.
`src/usr/local/pkg/pfblockerng.xml:50` — service/package registration and runtime PID status contract.
`tests/smoke/test_smoke_dns_proxy.py` — appliance-side service, transport, and Resolver settings assertions.
`tests/dns_proxy/test_integration_unbound.py:43` — Debian Unbound package and container environment, actual config clauses, runtime module and PROXY integration.
`tests/dns_proxy/test_unbound_clause_shape.py` — checked PHP generation versus integration configuration shape.
`tests/dns_proxy/test_unbound_shim.py` — expected Unbound structures and callback registration sequences.
`tests/dns_proxy/test_upstream_observer.py` — datagram producer fixtures, Unbound response representation and local consumer.
`tests/dns_proxy/test_dot.py` and `tests/dns_proxy/dot_helpers.py` — OpenSSL tooling, XML certificate fixtures, TLS handshakes and query framing.
`tests/dns_proxy/test_privilege_drop.py` and `tests/dns_proxy/test_listen_errors.py` — POSIX account/group calls and bind errno behavior exercised on the test host.
`tests/dns_proxy/test_dnswire.py` and `tests/dns_proxy/test_proxyv2.py` — DNS label/RDATA encodings and HAProxy wire-byte assertions.
`tests/dns_proxy/frontend_helpers.py` and `tests/dns_proxy/frontend_constants.py` — fake Unbound counterpart and end-to-end harness transport assumptions.
`tests/dns_proxy/test_frontend_e2e.py` and `tests/dns_proxy/test_connection_limits.py` — stream lifecycle, concurrency, and datagram/client assumptions.
`tests/dns_proxy/conftest.py` and `tests/dns_proxy/hang_guard.py` — fixture import/module isolation and watchdog signal semantics.
