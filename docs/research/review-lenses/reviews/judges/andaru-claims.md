# Claims to judge (Andaru)

The first three digits of an Id name the pull request (286, 267, 263).

| Id | Location | Claim |
|---|---|---|
| 286-F02 | `internal/config/lan_closure.go:197-345`; `internal/engine/config_api.go:574`; `internal/config/history.go:776-788` | The recovery copy carries ddns in view form and KeptDeclaration does not rewrite or drop it, so the copy is refused |
| 286-F08 | `internal/engine/ddns.go:535-537,542,549`; `internal/notify/notify.go:237,281-282,363-368` | From the third failure on, every failure raises the notice again with a new detail, and each is delivered to the channels |
| 286-F12 | `internal/ddns/rfc2136.go:85-86,92-94` | A TSIG time error is a stop answer, although a retry fixes it |
| 286-F17 | `internal/ddns/custom.go:165` | Every URL placeholder is query-escaped, also in the path, where + is a literal plus |
| 286-F18 | `internal/config/schema.go:111` | safePointer's field list gained the DDNS names but not secrets, so the path of a schema error stops before /secrets/... |
| 286-F19 | `internal/engine/ddns.go:278-336,159-167` | Each pass spawns ip, reads the store and rewrites ddns-state.json with an fsync, changed or not |
| 286-F20 | `internal/outbound/outbound_test.go:746-772` | TestDDNSClientDialsTheFamily fails intermittently: the stand-in server answers before it reads the request |
| 286-F21 | `internal/engine/ddns.go:294-298,541-565,586` | A changed entry starts over but its raised notice is not cleared; the text also says the hold ends only when "the entry changes" |
| 286-F24 | `internal/engine/ddns.go:179-183,222,260-270` | Link and prefix read errors are never logged, and a links failure on a delegated host source reads "the segment has no prefix yet" |
| 286-F26 | `internal/engine/ddns.go:358-367`; `status()` | A check source keeps its last current beside a waiting reason, and shows nothing before its first result |
| 286-F29 | `internal/engine/ddns.go:532-533,645` | A held entry reports a nextTry that never happens |
| 286-T1 | `internal/ddns/rfc2136_test.go:25-108` | RFC 2136: TCP fallback, REFUSED, NOTZONE, a reply that fails TSIG, the four other algorithms and the defaults are untested; the stand-in answers a bad key with no TSIG record |
| 286-T2 | `internal/engine/ddns_api_test.go:23` | Nothing asserts that Update now is audited as ddns.update |
| 286-T3 | `internal/ddns/api_test.go:209-213`; `internal/ddns/rfc2136_test.go:92` | Two "no secret in the error" assertions cannot fail, and unwrapURL has no test |
| 286-T4 | `internal/config/ddns.go:302-315`; `internal/config/ddns_test.go` | The config-to-engine resolution of a family (link, MAC, Delegated, Static64, ForceAfterDays) is asserted nowhere |
| 286-T5 | `internal/engine/ddns.go:299-302,380-382,416` | No test has a disabled entry, an unresolved secret or a waiting uplink |
| 286-T6 | `internal/host/links_linux.go:72-74,152-153` | ParseLinks' new fields are asserted by no fixture |
| 286-T8 | `internal/ddns/custom_test.go:26`; `internal/ddns/custom.go:205` | Regex quoting in success.regex is claimed and not pinned |
| 286-S03 | `internal/engine/ddns.go:241-243` | The IPv6 pick is the longest remaining lifetime with no preference for the published address, so the record can flip between two addresses |
| 286-S17 | `internal/config/ddns.go:222-241`; `internal/config/changes.go:952` | A tsigKey that is not base64, or an empty secret, is accepted at save and fails only at run time, retried forever |
| 286-S20 | `internal/engine/ddns.go:312-322,420-433`; `internal/bus/consumer.go:351` | Jobs nobody consumes pile up in the durable log for 7 days; a check source costs 288 durable jobs and results a day |
| 286-S25 | `internal/engine/ddns_api.go:26,53`; `openapi.json` | The handlers refuse a query string and a body with a status the OpenAPI operations do not list |
| 286-S26 | `cmd/andaru/ctl.go:445-452` | A transport failure of ddns update prints the "save response unavailable" text |
| 286-S27 | `internal/ddns/ddns_test.go:62-88` | The fake client ignores family, local address and the private flag and compares only the headers an exchange names; no test joins Run to the real ddnsClient |
| 286-S29 | `internal/outbound/outbound_test.go:764-769`; `internal/outbound/ddns.go:35-48` | The real client's local bind, TLS, no-redirect and no-proxy rules are unpinned; the IPv6 case accepts any error |
| 286-S30 | `internal/engine/ddns.go:324-334` | A deleted entry's state and notice cleanup has no test |
| 286-S31 | `internal/config/ddns.go:316-318` | The hash's dependence on the entry itself is not asserted |
| 286-S32 | `internal/engine/ddns.go:580,585-587` | Update now: the limit's release and the hold's release are untested |
| 286-S35 | `internal/engine/socket_linux.go:144-354`; `events.go:67` | The coordinator's wiring (result consumer, declare, nudges, grants, route) is exercised by no test |
| 286-S40 | `internal/config/ddns_test.go:463` | A secret left out of a replace is removed is asserted only as a validation error |
| 286-S42 | `internal/outbound/ddns.go:20,61-81`; `outbound.go:196-200` | The limit of 4, the job deadline, a malformed job and the gap ack are untested; no test forces any overlap |
| 286-D03 | Custom provider request body | In a Custom provider body that is not JSON, substituted values are inserted raw, form-encoded bodies included |
| 267-F4 | `internal/render/upnp.go:105` (`ext_ifname`); `internal/config/upnp.go:42-45` | Mapping rules match the uplink by interface index; a re-created uplink leaves them dead |
| 267-F6 | `internal/render/upnp.go:163-165`; `internal/generation/upnp.go:32` | ACL description is rendered into miniupnpd.conf; a cosmetic edit restarts miniupnpd |
| 267-F7 | `internal/render/upnp.go:163-165`; schema `acl[].description maxLength: 256` | Long non-BMP description exceeds miniupnpd's 1024-byte line; config refused |
| 267-F10 | `internal/render/upnp.go:216-228,152` | Port-less any-zone accept rule denies every mapping; PR text and warning say otherwise |
| 267-F11 | `internal/generation/upnp.go:225-232`; `internal/engine/upnp_api.go:74-82`; `cmd/andaru/wgstatus.go:34-36` | Clear answers 502 and audits failure although every mapping was dropped |
| 267-F15 | `web/src/screens/UpnpScreen.tsx:160-171`; `web/src/api.ts:142-143` | Refused stale save tells the user to close a panel that does not exist and reloads nothing |
| 267-F16 | `web/src/screens/UpnpScreen.tsx:414`; `internal/engine/upnp_api.go:57-62` | Clear button needs a successful status read; the server allows clear when status is unreadable |
| 267-F21 | `internal/generation/upnp.go:189` | strings.Fields(rest + " ")[0] panics on a bare header line |
| 267-F28 | `internal/render/upnp.go:126-131`; schema `maximum: 100000000` | Accepted bitrates exceed the UPnP ui4 field |
| 267-F35 | `internal/generation/upnp.go:194,203-222` | Client description keeps format characters; literal \xNN text is decoded |
| 267-F37 | `internal/engine/openapi.json:9600,9800` | Published openapi collection enums do not list upnp |
| 267-F42 | `internal/engine/security.go:121-124`; `internal/engine/upnp_api_test.go:30` | Capability of the clear and config routes pinned by no test |
| 267-F54 | `internal/render/upnp_integration_linux_test.go:46,50-52,83-85` | Two negative checks do not create the situation they name |
| 263-A1 | `internal/engine/apply_gates.go:128-132`; `internal/engine/applies_api.go:82-86`; `internal/render/wireguard.go:76-108`; `docs/dev/core-api.md:494` | NETDEV_CHANGE_UNSUPPORTED gate refuses every apply that changes a live WireGuard .netdev |
| 263-A3 | `internal/generation/realize.go:392-397` (`settle`), `:603-653` (`unmet`) | Failed networkctl delete of a changed device is only logged |
| 263-A4 | `internal/generation/realize.go:330-388` (`changedWireGuard`), callers in `Activate`, `swapAndVerify`, `Rollback` | changedWireGuard compares disk with target; a retry skips the recreate |
| 263-A7 | `web/src/screens/WireGuardScreen.tsx:775` | Saving with "allow listen port" off drops the stored allowListenSegments |
| 263-A12 | `scripts/ci/root-tests.sh:22-23`; `internal/render/nft_integration_linux_test.go:454`; `internal/render/nft_test.go:42` | CI never runs TestWireGuardFilterLoads or the networkd proof additions |
| 263-A13 | `internal/config/wireguard.go:154-195`; PR table "strict canonical host/port validation" | Endpoint validation accepts unspecified, multicast, broadcast, loopback and all-numeric hosts |
| 263-A8 | `internal/engine/wireguard_api.go:75-93` (`decodeBody`); `internal/engine/backup_api.go:578` (`strictJSON`); `docs/dev/core-api.md:173-175` | decodeBody accepts nulls and duplicate keys; third strict decoder |
| 263-A17 | `internal/engine/wireguard_api.go:378-394`; `cmd/andaru/wgstatus.go:51-78`; `internal/engine/pki_api.go:33`, `addon_bus.go:28` | wg-status files can be left in the state directory; helper re-creates a removed file |
| 263-A25 | `web/src/screens/ZonesScreen.tsx:42-64` | Zones screen does not count a WireGuard interface as a use of its zone |
| 263-A20 | `internal/config/wireguard_test.go:268-291` (`TestWireGuardReferences`) | TestWireGuardReferences zone and segment subtests pass without a WireGuard interface |
| 263-A21 | `internal/generation/wireguard_test.go:69-121` | Recreate tests pin only a .key content change |
| 263-B6 | `internal/engine/wireguard_api.go:238-241`; `internal/config/wireguard.go:356-383` | Export "key unresolved" guard tests PublicKey == "", which a restore does not clear |
| 263-B8 | `internal/engine/openapi.json:9637-9658` (`RenderedFile`); `internal/render/model.go:302-305`; `internal/render/wireguard.go:140-141` | OpenAPI RenderedFile schema forbids mode 0640 and owner |
| 263-B9 | `internal/engine/wireguard_api.go:325-370`; `web/src/screens/WireGuardScreen.tsx:350`, `:475-476` | Status joined against the saved head, not the applied generation |
| 263-B55 | `internal/engine/security.go:104-113` | vpn.control on keypair and export routes pinned by no test |
| 263-B18 | `internal/engine/wireguard_api.go:296` | Download name exceeds wg-quick's 15-character interface-name limit |
| 263-B29 | `web/src/screens/WireGuardScreen.tsx:1081` | Peer form field-error pattern drops the peer index |
| 263-B37 | `web/src/screens/WireGuardScreen.tsx:889-893` | Unresolved private key labelled as stored |
| 263-B42 | `web/src/screens/WireGuardScreen.tsx:1284-1309` | Clipboard failure titled as a generation failure |
| 263-B52 | `internal/engine/wireguard_api.go:252-274` | Unpinned: PSK export audit gate |
| 263-B53 | `internal/engine/wireguard_api.go:339-366` | Unpinned: active, applied, live override and enabled filter of the status join |
| 263-B54 | `web/src/screens/WireGuardScreen.tsx:117`, `:144`; `WireGuardScreen.test.tsx` | Unpinned: rewrite body that keeps other peers' PSKs; screen failure paths |
| 263-B57 | `internal/config/wireguard.go:358-408` | Unpinned: restore mismatch check and re-derivation |
| 263-B58 | `internal/config/wireguard.go:438-454` | Unpinned: an enabled peer's PSK enters the realization input |
| 263-B63 | `internal/config/changes.go:658-660` | Unpinned: "A WireGuard key must be set or exist." |
