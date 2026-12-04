# Limits review, run 2

Static review of ordinary operation, shutdown, startup failure, and test isolation at `8ce115ea7e36968faba216c9769fa5c4b268c29b`. Production basenames below refer to `src/usr/local/pkg/pfblockerng/dns_proxy/`. Test basenames refer to `tests/dns_proxy/`.

## Candidates

| Reach | Confidence | Location | Scenario, consequence, and evidence |
|---|---|---|---|
| supported | sure | pfb_dns_proxy.py:500 | Shutdown closes client writers and joins tasks created by `spawn`. TCP handlers are separate tasks scheduled by `asyncio.start_server` at line 480. A handler awaiting an upstream response has no dependency on the downstream writer closing. On a continuing event loop, it can resume at line 365 after line 762 has deinitialized the module and removed its shim. TCP handlers need to finish before module teardown. [Python server callback contract](https://docs.python.org/3/library/asyncio-stream.html#asyncio.start_server) |
| supported | sure | unbound_shim.py:449 | If the module directory is missing or inaccessible, `chdir` raises after `_saved`, builtins and the import path have changed, before the rollback block starts. A corrected retry in the same interpreter fails with “shim already installed.” The failure test at test_unbound_shim.py:346 raises later, during import. |
| latent | sure | pfb_dns_proxy.py:118 | A second boot in the same process overwrites the first boot's saved stderr before the shim rejects the second install. Shutting down the first module then restores its own redirected logger instead of the original stream. |
| supported | sure | pfb_dns_proxy.py:444 | Two proxy instances can bind distinct DNS endpoints while sharing a module directory. The second removes the first instance's active observer socket because it tests only the filesystem type. When the first stops, line 499 unlinks the second instance's socket. Observer reports then disappear even though the second proxy still handles DNS. The stale-socket test uses an already closed socket. |
| supported | sure | pfb_dns_proxy.py:454 | If setup fails after the observer socket binds, the exception path closes the descriptor but leaves the socket pathname. The failed endpoint never reaches `self._observer`, so normal stop cannot remove it. |
| supported | likely | pfb_dns_proxy.py:760 | An observer cleanup error other than a missing file propagates from `frontend.stop()`. The following module shutdown is skipped, including worker teardown and stderr restoration. This can happen if directory access changes during service. |
| supported | sure | pfb_dns_proxy.py:618 | With a hostname upstream, opening the UDP endpoint includes address resolution before the configured timeout starts. A slow resolver can delay an ordinary request beyond the operator's timeout. |
| supported | likely | pfb_dns_proxy.py:652 | Upstream TCP writes await flow control without a deadline. The connect and read timeouts cover separate awaits. If the upstream connection stalls during drain, the client handler can wait beyond the configured timeout. |
| supported | sure | pfb_dns_proxy.py:678 | The timeout accepts positive infinity as a float. With that setting a silent upstream has no finite response deadline. |
| default | sure | pfb_dns_proxy.py:751 | The startup message precedes SIGTERM handler installation. A supervisor or test that stops the process as soon as it reads the message can get signal termination instead of orderly shutdown. The subprocess helper at frontend_helpers.py:339 treats that message as readiness. |
| supported | sure | pfsense_dot.py:106 | Failure to create or write a temporary PEM propagates as a raw OS error. Only certificate loading is wrapped. If temporary storage is unavailable or full, `_dot_setup` misses the error and plain DNS also fails to start. |
| supported | sure | pfb_dns_proxy.py:724 | The suspended `serve` coroutine retains the entire DotSettings object, including the original private-key PEM bytes, for its lifetime. Only the port and initialized TLS context are needed after startup. |
| supported | sure | hang_guard.py:26 | Installing the fixture replaces any pending real-time alarm, and teardown clears the timer while restoring only its handler. Another test plugin or harness loses its previously scheduled deadline. A negative interval also raises before the cleanup block, leaving the replacement handler installed. [Python interval timer contract](https://docs.python.org/3/library/signal.html#signal.setitimer) |
| supported | likely | hang_guard.py:23 | The one-shot watchdog raises ordinary TimeoutError. Code under test catches that exception in several I/O paths. If one catches the alarm, the test can continue with its watchdog already spent. The watchdog regression test exercises a tight loop with no exception handler. |
| supported | sure | test_integration_unbound.py:218 | The same-name concurrency test delays replies for 0.3 seconds and checks answers and eventual log entries. A scheduling pause can let request one finish before request two reaches the proxy. The assertions also hold for sequential execution, so passing cannot establish that the implementation handled overlap. |
| supported | sure | test_integration_unbound.py:149 | A TCP port probe closes before the container binds and never reserves UDP. Concurrent jobs can take the port or a UDP listener may already hold it, producing an unrelated integration failure. dot_helpers.py:23 has the same close-before-use gap, including callers that infer a dead UDP upstream from a TCP probe. |
| supported | sure | frontend_helpers.py:194 | FakeProxyUpstream starts TCP before binding UDP. If UDP binding fails, async context entry raises and the exit method never closes TCP. Multi-client helpers at lines 282 and 300 likewise acquire several transports before entering the cleanup block. |
| supported | sure | test_integration_unbound.py:196 | Fixture cleanup starts after creation of the fake authoritative server, container and log tail. If log-tail startup raises, the container and authoritative thread survive failed setup. An earlier exception from config writing or Docker startup can also strand the thread. |
| supported | sure | frontend_helpers.py:158 | Every delayed reply retains its timer object in a list until the module-scoped authoritative server closes. Memory and final cancellation/join work grow with total delayed replies, including those long since delivered. |
| supported | sure | test_integration_unbound.py:120 | LogTail keeps every container log line for the module lifetime. A mark narrows a later search but never releases earlier lines. Each notification also rescans the requested suffix during an active wait. |
| default | sure | pfb_dns_proxy.py:208 | The bind docstring promises zero startup packet loss. Binding queues datagrams during boot, but the queue has finite capacity. On a busy resolver, datagrams arriving before service starts can still be lost. |

## Walk

- Followed ordinary UDP and TCP acquisition, upstream forwarding, timeout placement, cleanup ownership, stop ordering and module deinitialization. UDP reply handling closes an acquired upstream transport in a finally block. TCP shutdown and timeout coverage have the gaps above.
- Traced bind and partial bind cleanup, listener transfer into asyncio, socket pathname replacement and observer teardown against the corresponding stale-path test. Individual TCP/UDP bind failure closes previously acquired sockets for that address.
- Traced boot, callback installation, interpreter-global state, stderr and shutdown against the import failure and restore tests. The production failure boundary starts later than the first global mutation.
- Read the DoT settings and TLS-context lifetime. CA traversal records visited references. Temporary PEM handles normally close within their private directory. Temporary-storage failure and the original PEM object's lifetime differ from the normal cleanup case.
- Reviewed the observer producer's socket lifecycle and the fixed-format PROXYv2 serializer. The serializer builds one header per invocation and owns no persistent handle.
- Traced fixture clocks, concurrency coordination, ephemeral ports, Docker log following, fake upstream timers, child supervision and cleanup on failed fixture entry. The actors relevant to the findings are event-loop tasks, module workers, the parent or supervisor, concurrent test jobs, and a second proxy sharing the observer directory.

## Outside my area

No additional candidates recorded.

## Not checked

No runtime tests, pfSense deployment, or vulnerability reproductions. This report covers operational and test-lifecycle findings. The exhaustive hostile-input discovery and entire-file test walk requested by the brief are incomplete.
