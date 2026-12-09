#!/bin/sh
# ExecStopPost of leveret@<port> (docs/app.md, "Blue/green deploys"): moves the jobs this stopped instance journaled
# but never finished into the live instance's journal and tells it to run them. When this instance is the live one,
# its own restart runs them.
# Usage: handover-journal.sh <port>
set -eu

port=$1
jobs=${LEVERET_DATA:-/var/lib/leveret}/jobs
# the live instance is the one the public endpoint points at
live=$(tailscale funnel status 2>/dev/null | sed -n 's/.*127\.0\.0\.1:\(809[01]\).*/\1/p' | head -n 1)
if [ -z "$live" ] || [ "$live" = "$port" ]; then exit 0; fi
[ -d "$jobs/$live" ] || mkdir -m 700 "$jobs/$live"
moved=0
for entry in "$jobs/$port"/*.json; do
  [ -e "$entry" ] || continue
  mv "$entry" "$jobs/$live/"
  moved=$((moved + 1))
done
# the main process only: a runner that gets SIGHUP stops its review
[ "$moved" -eq 0 ] || systemctl kill --kill-whom=main --signal=SIGHUP "leveret@$live.service"
