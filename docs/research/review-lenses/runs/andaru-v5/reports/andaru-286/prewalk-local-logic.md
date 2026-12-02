> Pre-walk by a quick scout. Not complete, possibly wrong, and no limit on where the reviewer looks.

Checkout: `/tmp/claude-0/-root-git-leveret/4181ce68-c09e-4c36-8160-aa6101022445/scratchpad/andaru-286`. Line numbers are from branch `pr`.

1. `internal/engine/ddns.go:46` `ddnsBackoff`: shift `5s<<min(max(n-1,0),6)` clamped to 5m. Check n<=0, large n, and Go version for builtin min/max.
2. `internal/engine/ddns.go:110-177` `newDDNSCoordinator`, `load`, `save`: persisted state read back. Missing dir, corrupt or partial file, entries removed from config.
3. `internal/engine/ddns.go:198-252` `link`, `own`, `host`: family selection over address sets. Empty, multiple, or unexpected families.
4. `internal/engine/ddns.go:278` `schedule`: returned duration at zero, negative, or nil-entry inputs.
5. `internal/engine/ddns.go:341` `observe`: state transitions on address change and on unchanged address.
6. `internal/engine/ddns.go:379` `due`, `405` `job`: boundary at due == now, first run with zero last-update time.
7. `internal/engine/ddns.go:456` `handle`: bus message dispatch. Unknown topic, malformed payload.
8. `internal/engine/ddns.go:530` `failed`, `541` `tell`: stop and raise flags, backoff reset after success.
9. `internal/engine/ddns.go:569` `updateNow`: named returns `ok, err` on each early return; unknown entry id.
10. `internal/engine/ddns.go:630` `status`: reads coordinator state; check lock use against writers.
11. `internal/engine/ddns_api.go:25` `ServeHTTP`: method and path handling, body size, error status codes.
12. `internal/ddns/ddns.go:143` `Run`: combining per-family outcomes; `Stop` propagation when one family fails.
13. `internal/ddns/ddns.go:193` `familyOf`: IPv4-mapped IPv6 (`::ffff:a.b.c.d`) against the family label.
14. `internal/ddns/ddns.go:201-255` `check`, `checkOne`, `unwrapURL`: response body parsing; empty body, whitespace, invalid IP, wrong-family IP returned by service.
15. `internal/ddns/ddns.go:263` `redact`: substring replacement of secrets. Empty secret string, overlapping secrets, secret present in error text.
16. `internal/ddns/ddns.go:273` `snippet`: truncation boundary; splitting multibyte UTF-8.
17. `internal/ddns/ddns.go:287-298` `names`, `recordType`, `each`: duplicate names, families absent from the `due` map, map iteration order.
18. `internal/ddns/ddns.go:103`, `132` `endpoint`, `Families`: unknown provider falls through to default.
19. `internal/ddns/api.go:24-47` `apiSettings`, `refused`, `apiFailed`, `noZone`, `zoneErr`: status boundaries (4xx/5xx, 429) and wrapped error shape.
20. `internal/ddns/api.go:52`, `101`, `147`, `196` Cloudflare, Hetzner, DigitalOcean, Porkbun `Update`: per-family loop, empty `due`, record found vs not found, create vs update branch, TTL.
21. `internal/ddns/api.go:253-275` `cmpErr`, `same`, `relativeOr`: IP string comparison across formats (IPv6 compression); apex (`@`) and host-equals-zone cases.
22. `internal/ddns/duckdns.go:23`, `40` `Update`, `duckdnsSend`: `all` vs `due` map use for the `ipv6=` parameter; `OK`/`KO` body check.
23. `internal/ddns/rfc2136.go:38`, `46` `Update`, `rfc2136Send`: nil `due`, per-family record type, TSIG setup.
24. `internal/ddns/custom.go:44` `CheckCustom`: template validation; `%IP%` vs `{ip}` placeholders; `secrets` handling.
25. `internal/ddns/custom.go:95` `pfsense`: `ReplaceAll` ordering against other placeholders.
26. `internal/ddns/custom.go:101`, `127` `Update`, `customSend`: use of the `all` map for multi-address templates.
27. `internal/dnsapi/dnsapi.go:77` `Public`: range boundaries (100.64/10, fc00::/7, IPv4-mapped, 6to4). Compare with base `internal/acme/dns.go:171` (now delegates). Obligation 5.
28. `internal/dnsapi/dnsapi.go:46` `PublicOnly`: `host:port` parsing, IPv6 brackets.
29. `internal/dnsapi/dnsapi.go:91` `Call`: status codes, nil `body` and `out`, body close, response size limit. Compare base `internal/acme/dns.go:185`.
30. `internal/dnsapi/dnsapi.go:136` `Zones`: single-label input, trailing dot, empty string, ordering. Compare base `internal/acme/dns.go:230`. Obligation 5.
31. `internal/dnsapi/dnsapi.go:146` `Relative`: `TrimSuffix` no-op when `fqdn == zone`; check every caller.
32. `internal/dnsapi/dnsapi.go:154`, `173`, `195`, `217` `CloudflareZone`, `HetznerZone`, `DigitalOceanDomain`, `PorkbunDomain`: first-match loop over names, empty names, error when no zone matches. Moved from base `internal/acme/dns.go` (`cloudflare` at 129, `hetzner` at 157, `digitalocean` at 180, `porkbun` at 207). Compare each.
33. `internal/dnsapi/dnsapi.go:210` `PorkbunKeys`: writes into the caller's `extra` map (aliasing).
34. `internal/acme/dns.go:26` `publishDNS` and `61` `propagated`: rewritten (base lines 38, 73). Cleanup closure on error paths; old base had no `propagated` `values` loop of this shape.
35. `internal/acme/dns.go:242-400` (base) against new `internal/dnsapi` providers: `internal/acme/dns.go:121`, `401` `acmeDNS` and `409` `webhook` stay here. Confirm the ACME path still passes the same arguments.
36. `internal/config/ddns.go:71` `prepareDDNS`: keeping old secrets when `old` is nil, not a map, or missing keys.
37. `internal/config/ddns.go:93-113` `ipv6Uplink`, `ddnsStatic64`, `ddnsInterfaceID`: prefix-length boundaries (/64), interface ID parse for zero and invalid strings.
38. `internal/config/ddns.go:124` `validateDDNS` (about 120 lines): boundaries on interval, TTL, hostname length, empty lists, duplicate entries; error accumulation vs early return.
39. `internal/config/ddns.go:247` `decodeSettings`, `283` `DDNS`, `291` `ddnsEntriesOf`: null raw message, unknown fields, disabled entries.
40. Schema and sync files a reviewer may skip: `internal/config/schema.json` (+578), `internal/config/backup-secret-schema.json`, `internal/config/secret-schema.json`, `internal/engine/openapi.json`, `internal/config/changes.go` (+20/-), `internal/config/sqlite.go`, `internal/outbound/outbound.go:48` (changed) and `internal/outbound/ddns.go:29-54`.

Possible defect, unverified: `internal/ddns/ddns.go:263` `redact` with an empty secret string may replace every position in the text.
