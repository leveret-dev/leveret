> Pre-walk by a quick scout. Not complete, possibly wrong, and no limit on where the reviewer looks.

Ordered most relevant first. Paths are in the `pr` branch of the checkout.

1. `internal/engine/wireguard_api.go` `peerConfig` (~L198-300): request body fields (endpoint, dns, allowed IPs) and stored interface values are concatenated straight into client `.conf` text (L244-293). Check for newline or section injection in Address, DNS, AllowedIPs, Endpoint and PublicKey lines.
2. `internal/engine/wireguard_api.go` `peerConfig` PSK branch (~L256-276): the preshared key is returned to the requester. Check which actor may call it, and that the audit intent is recorded before the key is read (the comment at L258 says it is).
3. `internal/engine/wireguard_api.go` `formatClientEndpoint` (~L131-195): parses untrusted host[:port] and IPv6 input. Check bracket, port range and whitespace handling.
4. `internal/engine/wireguard_api.go` `ServeHTTP` and `decodeBody` (~L44-100): authorisation gate per route, body size limit, unknown-field handling, method checks.
5. `internal/engine/wireguard_api.go` `keypair` and `newWireGuardKey` (~L96-130): server-side private key generation. Check the RNG source, that the private key appears only in the response and never in logs, audit rows or storage.
6. `internal/engine/wireguard_api.go` `statusView` and `runtime` (~L325-400): writes a temp file (`tmp.Name()`, L382) and hands it to the status command. Check temp-file creation mode, race or symlink exposure, and cleanup.
7. `cmd/andaru/wgstatus.go` (L29 `exec.CommandContext(name, args...)`): spawns external `wg` by name, so PATH lookup applies. Check who controls `name` and `args`, and whether a fixed absolute path is used.
8. `internal/generation/wgstatus.go` (new, 94 lines): parser for `wg show` dump output. Check field-count assumptions, missing or extra fields, duplicate peers, and very large output.
9. `internal/render/wireguard.go` `wireguard()` (~L65-130): values from config (AllowedIPs, Endpoint, Ifname, DNS, MTU) are interpolated unquoted into systemd-networkd INI lines (L78-115). Check for newline, `[Section]` and `=` injection, and whether config validation fully blocks it before render.
10. `internal/render/wireguard.go` `wireguardListeners` (~L146-170): interface names and ListenPort go into nftables rules via `quoted(names)`. Check nft quoting and injection through `Ifname`.
11. `internal/render/nft.go` (+12 lines): new rule text built from wireguard data. Pairs with item 10.
12. `internal/render/wireguard.go` `secretFile` (~L134-141): writes real key content next to a redacted copy. Check file mode, owner and directory placement of the `.key` file, and whether the real content reaches any path that outlives the render (logs, diagnostics, `Sources`).
13. `internal/render/render.go` and `internal/render/model.go` (+1, +9): how the rendered output with real secret content is passed on and who can read it.
14. `internal/config/wireguard.go` (new, 515 lines): main validation of Endpoint, AllowedIPs, DNS, Ifname, ListenPort, MTU and key formats. Check that every field reaching the renderer (item 9) is validated, and check the PublicKey derivation on write.
15. `internal/config/wireguard.go` `secrets()` (L52-60) and `wireguardSecretFields` (L64-): which secret refs a WireGuard interface and its peers hold (`privateKeyRef`, `presharedKeyRef`). Check that none is missed by the secret machinery.
16. `internal/config/secrets.go` `secretKind` and `secretScopeForOp` (~L251-275): secret kind isolation. Check that WireGuard keys cannot be bound or read through another collection or add-on scope.
17. `internal/config/secrets.go` `heldSecrets` (~L170-230) and `secretPrecondition` (L40-65): the WireGuard pkiKey-like entries (L216) and the precondition checks on write. Check that a stale or wrong version cannot overwrite a key.
18. `internal/config/secrets.go` `validateSecrets` (L68-105): size limit (`maxSecretBytes`) and NUL check. Check that the PSK and private key values pass the same checks.
19. `internal/config/history.go` (new, +41) and `internal/config/changes.go` (+53): history and diff records. Check whether private keys or preshared keys are stored or diffed in plaintext, and whether redaction applies to them.
20. `internal/config/views.go` (+29): read views. Check whether a read-only or lower-privilege role sees `privateKeyRef` or PSK values.
21. `internal/config/sqlite.go` (+11) and `internal/config/restore_linux.go` (+2): persistence of the new tables and restore path. Check file modes and whether key material is kept at rest in clear.
22. `internal/config/schema.json` (+379): the first input gate. Check `pattern`, `maxLength` and `format` on endpoint, AllowedIPs and key fields, and whether any field lacks a bound.
23. `internal/config/canonical.go` (+7) and `internal/config/acme.go` (+5): canonicalisation and a shared secret-handling helper touched by this change. Check they still behave for existing secret kinds.
24. `internal/config/lan_closure.go` (+42): closure logic that now covers WireGuard interfaces. Check which tenant or party can cause other objects to be pulled in or affected.
25. `internal/engine/security.go` (+7) and `internal/engine/api.go` (+5): route registration and the authorisation table. Check that new WireGuard routes are present and default-deny.
26. `internal/engine/config_api.go` (+9) and `internal/engine/openapi.json` (+9): write paths for WireGuard config and their declared security requirements.
27. `internal/engine/socket_linux.go` (+5): socket creation and permissions. Check who can connect to the API socket after this change.
28. `internal/generation/realize.go` (+162) and `internal/generation/store.go` (+21): writes generated files and key files to disk. Check ownership, mode, atomic write, and the path constructed from interface names.
29. `internal/generation/ownership.go` (+3): ownership rules for generated files. Check that WireGuard outputs are owned and not writable by others.
30. `cmd/andaru/realize.go` (+9) and `cmd/andaru/ctl.go` (+6): CLI paths that may print configs or keys to stdout or logs. Check the raw-content-to-stdout rule.
31. `web/src/screens/WireGuardScreen.tsx` (L1281-1295): downloads and copies the complete client config, which contains the private key. Check where that content is held and whether it is persisted, logged or sent.
32. `web/src/screens/WireGuardScreen.tsx` (L1142, L1326): the browser replaces `<PRIVATE_KEY>` locally. Check that the generated private key never reaches the server or any storage, including React state persisted or exposed through devtools.
33. `web/src/download.ts` (`triggerDownload`) with `generated.filename` (WireGuardScreen.tsx L1281): filename comes from the server response. Check sanitisation of the name in the download.
34. `web/src/qr.ts` (L301 length check, byte-mode encoder): encodes the config, which includes the private key, into a QR image. Check that no network request or persistence accompanies it, and that the length check fails closed.
35. `web/src/api.ts` (+70): new fetch calls. Check credentials mode, CSRF handling on POST routes, and whether export responses are cached.
36. `web/src/screens/RoutesScreen.tsx` (+109) and `web/src/Shell.tsx` (+9): server-supplied names and endpoints rendered in the UI, plus navigation gating. Check for `dangerouslySetInnerHTML` or unescaped markup. Client-side gating is not a security boundary.
37. `image/Containerfile` (+2): a package or version change for the WireGuard tooling. Check the source is pinned and trusted.
38. `packaging/man/andaru-realize.8` and `packaging/man/andaru-ctl.8` (+3, +2) and `docs/dev/core-api.md` (+19): documented contracts for the new export and status behaviour. Read them only where a changed line depends on the contract.

Possible defect, one line, unverified: `internal/engine/wireguard_api.go` L244-251 joins `DNS` and `AllowedIPs` from the request body with `strings.Join` and no visible per-element validation in this excerpt. Confirm that `peerConfig` validates every element before the write at L244 (validation at L207-217 may cover only some fields).
