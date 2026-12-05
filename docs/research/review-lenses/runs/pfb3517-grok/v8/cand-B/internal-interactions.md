# Internal interactions — run B

Scope was the new Python under `dns_proxy/` and `tests/dns_proxy/`, read from the last path back to the first (tests, then product). The other side was `pfb_unbound.py` and the PHP/shell that start the proxy, move Unbound, and stage the chroot. The pre-walk was used as a lead list only. Its note that `unbound_shim.uninstall` leaves injected builtins behind is not a defect: names that were absent are stored as `_MISSING` and deleted on the way out (`unbound_shim.py:469-472`), and `test_unbound_shim.py` covers both the success path and a failed import.

## Candidates

### 1. DNSBL now runs before Unbound's cache and local data

- Reach: `supported`. Confidence: `sure` for cache, `likely` for local-data.
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:358` (`operate` on `MODULE_EVENT_NEW` before any forward); `src/usr/local/pkg/pfblockerng/pfb_unbound.py:7517` (the module's own comment that cache hits are served before `operate`); `pfb_unbound.py:3863` (`inplace_cb_reply_local`).
- What is wrong: Inside Unbound, a cache hit never enters `operate`, and local-data (host overrides, DHCP registrations, local aliases) is answered before the python module. The proxy always calls `operate` first and only forwards when the module returns `MODULE_WAIT_MODULE`.
- Scenario: DNS proxy on. A name is in Unbound's cache, or it is local-data, and it also matches a DNSBL, regex, or wildcard rule.
- Consequence: The client gets the sinkhole instead of the override or the cached answer. A name that was allowed, cached, and later added to a list stops resolving immediately, where it used to keep resolving until the TTL. Every lookup, including ones Unbound could have answered from cache, pays for a Python decision.
- What would settle the local-data half: Unbound's request path (`local_zones_answer` before a mesh state). The cache half is what `pfb_unbound.py` is written around (`inplace_cb_reply_cache` versus `operate`).

### 2. DNS reply log no longer says cache or local, and the logged type can be RRSIG

- Reach: `default` for the label change once the proxy is on (cache hits are ordinary); `supported` for the RRSIG type. Confidence: `sure` for the label, `likely` for RRSIG.
- Where: `pfb_dns_proxy.py:411` (only `reply` or `reply_servfail` is fired); `pfb_unbound.py:7691` (MODDONE always logs `m_type` `"reply"`); `pfb_unbound.py:3502` and `3639` (`"cache"` selects the query type and rewrites a 10-digit TTL); `unbound_shim.py:210-216` (an RRSIG is attached only when the covered set is already present); `pfblockerng.inc:19847` (unified.log copies `m_type` and `q_type` through).
- What is wrong: Answers Unbound used to log from `inplace_cb_reply_cache` / `inplace_cb_reply_local` are now logged from the MODDONE `"reply"` path. Separately, `_build_rrsets` leaves an RRSIG that arrives before its RR as its own first rrset. `get_o_type` then reports that first set. Unbound's own rrset builder attaches the signature to the covered set regardless of order, so `rrsets[0]` stayed the address.
- Scenario: Proxy on, a repeated lookup (cache) or a host override (local). Or a client with the DO bit, and an answer whose RRSIG precedes the A/AAAA.
- Consequence: `dns_reply.log` and `unified.log` record those rows as `reply` instead of `cache` or `local`, and `q_type` becomes the first answer RR's type (RRSIG, when that RR is first) instead of the query type. A report that splits cache hits from live lookups stops seeing the cache hits. The address column still finds a later A, so the IP can be right while the type is wrong.
- What would settle the RRSIG half: one DNSSEC answer with the signature before the address, and the row `get_details_reply` writes.

### 3. Unbound caches the answer from before the module rewrites it

- Reach: `supported`. Confidence: `sure`.
- Where: `unbound_shim.py:110` (`storeQueryInCache` returns true and stores nothing); `pfb_dns_proxy.py:359-372` (the client's original query is forwarded, then MODDONE may replace `return_msg`); `pfb_unbound.py:7373` and `7668` (`storeQueryInCache` / `no_cache_store` are how the module keeps the shared cache from serving the wrong answer); `pfblockerng.inc:12488` (Unbound keeps listening on loopback `5354` with no proxy protocol).
- What is wrong: SafeSearch plants a CNAME and asks for it to be cached as a referral. CNAME-chain blocking and a Group Policy bypass set `no_cache_store` so the pre-decision answer is not reused. The shim ignores both. The proxy has already forwarded the original query, so Unbound's cache holds the unfiltered answer. The flag lives only on the proxy's qstate.
- Scenario: Proxy on. SafeSearch CNAME redirect, or a CNAME chain the module then blocks, or a bypassed client. Anything then queries Unbound on `127.0.0.1:5354` (or `unbound-control`), not the proxy on port 53.
- Consequence: That client gets the real address, not the SafeSearch target or the sinkhole. Proxy clients still get the rewrite, because the module runs on every query. The two consumers of the same name disagree.

### 4. The SafeSearch chase is one UDP query and does not follow a truncated answer

- Reach: `supported`. Confidence: `likely`.
- Where: `pfb_dns_proxy.py:399-402`; `dnswire.py:123` (chase OPT advertises 1232 bytes and copies the client's DO bit); `pfb_unbound.py:7312` (the module expects the iterator to chase).
- What is wrong: The iterator follows TC by retrying over TCP and walks a CNAME chain itself. The proxy sends one recursive query for the planted target, on the same transport as the client, with RD only (CD is not copied) and DO if the client set DO. It keeps `answers` and drops authority. It does not look at TC. A `WireError` from a cut-off packet becomes SERVFAIL in `resolve`'s handler, so the baked address never runs.
- Scenario: SafeSearch CNAME, client query over UDP, DO set or a target answer bigger than 1232 bytes.
- Consequence: The client gets the baked address (when the truncated message parses but has no A/AAAA) or SERVFAIL (when it does not parse), not the live target. The chase is also a second client query: Unbound's query log, access control, and any per-client accounting see the client asking for the SafeSearch target, which the iterator used to resolve as a subquery.
- What would settle it: a target whose signed answer sets TC on a 1232-byte UDP chase, and the reply the proxy returns.

### 5. An upstream-block report can be dropped with no further log line

- Reach: `supported`. Confidence: `sure` for the mechanism.
- Where: `pfb_upstream_observer.py:91-94` (`sendto` `OSError` is ignored; other errors warn once); `pfb_dns_proxy.py:95-96` and `277-286` (more than 8 options, or one option over 8192 hex digits, is a malformed report); `pfb_dns_proxy.py:426-429` (malformed reports warn once).
- What is wrong: Inside Unbound the callback ran in process and could not be dropped for size or a full socket. The observer sends one datagram and continues. The proxy refuses over-cap reports and then stays quiet.
- Scenario: Proxy on, Resolver forwarding (the only time the observer is loaded). The unix socket buffer is full, or one upstream answer carries more than 8 EDNS options.
- Consequence: `dnsbl.log` misses the `Upstream_Block` row and the Upstream counter does not move. The client still gets Unbound's rewritten answer. After the first malformed datagram, later ones are silent.
- What would settle the cap half: an upstream answer with 9 EDNS options including EDE 15, and whether a row is logged.

### 6. The observer fails the query on any Unbound event it does not list

- Reach: `supported`. Confidence: `suspicion`.
- Where: `pfb_upstream_observer.py:70-76`. `test_upstream_observer.py:147` pins `MODULE_EVENT_REPLY` (value 2) to `MODULE_ERROR`.
- What is wrong: NEW, PASS, and MODDONE pass the query on. Every other event sets `MODULE_ERROR`, which fails the client lookup. The module is `python_order: pre_validator` (`pfblockerng.inc:12556`), so it sits on the live resolution path whenever the Resolver forwards.
- Scenario: Unbound delivers `module_event_reply`, `module_event_capsfail`, `module_event_noreply`, or `module_event_error` to this pass-through script.
- Consequence: The client gets SERVFAIL for a lookup Unbound would otherwise have answered.
- What would settle it: which of those events a pre-validator python module that never creates a subquery actually receives, in the Unbound pfSense ships (the integration image is Debian trixie's unbound).

### 7. `log_info` / `log_warn` / `log_err` from the module no longer go to Unbound's log

- Reach: `default` once the proxy is on. Confidence: `sure`.
- Where: `unbound_shim.py:78-92` (prints to `sys.__stderr__`); `pfblockerng.inc:4061` (that stderr is `daemon -o` `/var/log/pfblockerng/dns_proxy.log`). The observer's `log_warn` is still Unbound's, because that script runs inside Unbound.
- What is wrong: pythonmod's `log_info` wrote into Unbound's log. The same calls (`script loaded`, SafeSearch store failure, reload declined, script exiting) now go only to `dns_proxy.log`. Nothing in the PHP side reads those strings back.
- Scenario: Proxy on, an operator or a log check tails Unbound's log for `[pfBlockerNG]`.
- Consequence: Those lines are absent from Unbound's log. A reload the watcher declined is only on `dns_proxy.log`.

## Outside my lens

- `dnswire` rejects a name with more than 127 compression hops and a query with more than 8 non-question RRs (`test_hostile.py`). I did not follow those into a consumer.
- The DoT context's minimum TLS version and passphrase callback. I stopped once the settings matched the keys PHP leaves in `config.xml`.

## Not checked

- Unbound's C sources (which `operate` events a pass-through module gets, the exact string of `comm_reply.addr`, and `local_zones_answer` versus the mesh). The integration tests name that behavior; I did not run them.
- Line-by-line: `test_hostile.py`, `test_connection_limits.py`, `test_dot.py` after the settings cases, `frontend_helpers.py`, `dot_helpers.py`, `hang_guard.py`, and the rest of `pfb_unbound.py` past `operate` (the matcher). I used those only where a consumer of a changed property pointed at them.
- pfSense `unbound_acls_config()` against `pfb_dns_proxy_acl_networks`, beyond the comment and the branches in that function.
- A private copy of the tree. Nothing was executed.
