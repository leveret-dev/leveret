#!/bin/sh
# Blocks local networks for the harness container whose network namespace this helper shares
# (`--network container:<name>`). Only this helper holds NET_ADMIN; the harness container runs
# with every capability dropped, so it cannot undo the rules.
# Arguments: further IPv4 addresses to reject (the host's own addresses, which the bridge reaches).
# LEVERET_PROXY_UID (web access off): only that uid, the egress proxy's, may leave the namespace, DNS included;
# every other non-loopback packet is rejected, so the harness reaches the web only through the proxy.
set -eu

proxy=${LEVERET_PROXY_UID:-}
case $proxy in
  *[!0-9]*) echo "LEVERET_PROXY_UID must be a uid, not $proxy" >&2; exit 2 ;;
esac
own=
[ -z "$proxy" ] || own="-m owner --uid-owner $proxy"

ipt=iptables
"$ipt" -S OUTPUT >/dev/null 2>&1 || ipt=iptables-legacy

"$ipt" -A OUTPUT -o lo -j ACCEPT
# A resolver at a local address (the host's resolver under Docker's default bridge, or the
# gateway under Podman) stays reachable on port 53 only.
for ns in $(awk '$1 == "nameserver" { print $2 }' /etc/resolv.conf); do
  case $ns in *:*) continue ;; esac
  # $own is empty or three words: unquoted on purpose.
  # shellcheck disable=SC2086
  "$ipt" -A OUTPUT -d "$ns" -p udp --dport 53 $own -j ACCEPT
  # shellcheck disable=SC2086
  "$ipt" -A OUTPUT -d "$ns" -p tcp --dport 53 $own -j ACCEPT
done

# The default gateway, from /proc/net/route (hex, little-endian).
gw=$(awk 'NR > 1 && $2 == "00000000" { print $3; exit }' /proc/net/route)
if [ -n "$gw" ]; then
  gw=$(printf '%d.%d.%d.%d' "0x$(echo "$gw" | cut -c7-8)" "0x$(echo "$gw" | cut -c5-6)" "0x$(echo "$gw" | cut -c3-4)" "0x$(echo "$gw" | cut -c1-2)")
fi

for net in 0.0.0.0/8 10.0.0.0/8 100.64.0.0/10 169.254.0.0/16 172.16.0.0/12 192.0.0.0/24 \
  192.168.0.0/16 198.18.0.0/15 224.0.0.0/4 240.0.0.0/4 $gw "$@"; do
  "$ipt" -A OUTPUT -d "$net" -j REJECT
done

if [ -n "$proxy" ]; then
  "$ipt" -A OUTPUT -m owner --uid-owner "$proxy" -j ACCEPT
  "$ipt" -A OUTPUT -j REJECT
fi

# IPv6: loopback only. Local IPv6 ranges are not worth enumerating; IPv4 reaches the web.
if [ -e /proc/net/if_inet6 ]; then
  ip6=ip6tables
  "$ip6" -S OUTPUT >/dev/null 2>&1 || ip6=ip6tables-legacy
  "$ip6" -A OUTPUT -o lo -j ACCEPT
  "$ip6" -A OUTPUT -j REJECT
fi
