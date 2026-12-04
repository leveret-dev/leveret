# Andaru findings first left out of andaru-project/andaru#367

Added to that issue on 2026-12-02 as rows 263-A2, 263-A10, 286-F05 and 286-D01: Andaru is unreleased, so nothing
needed private handling.

Left out because each describes a way to disclose a secret. Full rows:
`runs/andaru-v5/reports/andaru-<n>/FILTER.md`. Status on `main` at `77030295` (2026-12-02), by reading only:

- andaru#263 A2 (High, hostile, write reproduced at the reviewed head): a peer's `presharedKeyRef` can bind the
  interface's private-key secret, and the PSK export then returns that private key. **Still appears to hold on
  `main`:** `Store.WireGuardPeerExport` reads the referenced secret with no ownership check. Being worked on under andaru-project/andaru#367.
- andaru#263 A10 (Medium): the PSK export audit record targets the interface ID, not the peer. **Still holds on
  `main`.** Handed over with A2.
- andaru#286 F05 (High, hostile, not run): `ddns-update` and `ddns-result` missing from both add-on bus deny
  lists. **Fixed before merge:** the merge commit of andaru#286 (`b84765b6`) lists both topics in
  `internal/bus/addons.go` and `internal/addon/manifest.go`. Never on `main`.
- andaru#286 D01: DDNS credentials are published in the durable bus log. A documented design choice; with F05
  fixed it is no longer a leak route by itself.
