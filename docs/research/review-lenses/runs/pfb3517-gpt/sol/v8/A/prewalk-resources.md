> Pre-walk by a quick scout. Not complete, possibly wrong, and no limit on where the reviewer looks.

`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:84` Declared connection, query, observer, and handshake limits.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:460` `spawn`, `_task_done`, `serve_listeners`, and `stop` for task ownership, listener multiplicity, cancellation, and shutdown.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:505` `_turn_away` and `_tcp_client` for admission, pending handshakes, stream buffers, frame deadlines, and release.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:557` `_UdpServer` for admission, task retention, and per-query transport costs.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:613` `_forward_udp` and `_TcpUpstream` for socket, future, retry, and stream lifetimes.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:327` `resolve` and `_chase_cname` for per-request parse cost, additional upstream operations, and aggregate wait.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:670` `parse_args` and `serve` for admitted values, acquisition order, partial startup, and signal lifecycle.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:189` `Listener`, `bind`, and `bind_all` for descriptors per address and partial bind cleanup.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:267` `_upstream_report` and `serve_observer` for input representation bounds, socket allocation, and path cleanup.
`src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py:198` `_read_labels`, `_expand_rdata`, and `parse` for name expansion, pointer walk work, and decoded object multiplicity.
`src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py:299` `encode` and RR converters for output length, compression offset, and field width limits.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfsense_dot.py:39` `_decode`, `_ca_chain`, `read_settings`, and `server_context` for retained certificate material and temporary-file lifetime.
`src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:196` `_build_rrsets`, `DnsMsg`, and `DNSMessage` for per-reply allocations and conversion widths.
`src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:428` `install` and `uninstall` for imported globals, callback registry ownership, and teardown.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:104` Stderr sink, module boot, and shutdown for process-wide handles and module teardown.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py:47` Observer initialization, deinitialization, and callback sender for datagram socket ownership, send mode, and payload size.
`src/usr/local/pkg/pfblockerng/dns_proxy/proxyv2.py:12` PROXY header byte overhead and address/port widths.
`src/usr/local/pkg/pfblockerng/pfblockerng.inc:3977` `pfb_dns_proxy_listen` and `pfb_dns_proxy_service` for address multiplicity, deployed arguments, pid/log files, and supervisor deadlines.
`src/usr/local/pkg/pfblockerng/pfblockerng.inc:12490` Resolver-side listener and PROXY protocol port configuration.
`src/usr/local/pkg/pfblockerng/pfblockerng.inc:12290` Observer enable predicate and module ownership during forwarding.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:1526` `init_standard` for workers, file handles, logging, and snapshot allocations in the proxy process.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:3948` `deinit` for worker, queue, and handle shutdown.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:559` Reload memory gate, snapshot construction, and watcher lifetime.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:3103` Database worker and enqueue path for queue limits and flush behavior.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:3419` Logging queue handler and setup for queue admission and listener ownership.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:6481` `_LruCache` for retained per-name decisions and eviction.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:7312` `safesearch_cname_redirect` for module-generated follow-up work.
`src/usr/local/pkg/pfblockerng/pfb_python.sh` Interpreter wrapper used by the deployed supervisor.
`docs/misc/architecture-notes.md:422` Deployed listener derivation and service lifecycle contract.
`docs/misc/external-process-waits.md:99` Quantitative supervisor stop, start, and configuration lock claims.
`tests/dns_proxy/test_connection_limits.py` TCP/DoT admission, handshake and idle deadlines, and freed slots.
`tests/dns_proxy/test_hostile.py` Pointer-work bounds, UDP admission, descriptor exhaustion, write backpressure, and upstream reconnect expectations.
`tests/dns_proxy/test_dot.py` CA traversal and temporary key-file cleanup expectations.
`tests/dns_proxy/test_listen_errors.py` Partial bind and startup failure coverage.
`tests/dns_proxy/test_frontend_e2e.py:352` Stderr restoration, CLI defaults, upstream reuse, and service shutdown.
`tests/dns_proxy/test_upstream_observer.py` Observer socket and datagram report size or failure expectations.
`tests/dns_proxy/test_integration_unbound.py` Resolver-side connection and forwarding behavior under real Unbound.
`tests/php/DnsProxyServiceTest.php` Generated service arguments and process teardown expectations.
`.agents/context/lang-python.md` Project Python runtime and implementation constraints.
