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
set -- "$jobs/$port"/*.json
[ -e "$1" ] || exit 0
# shellcheck disable=SC2174 # jobs/ exists: only the live instance's own directory may be missing
mkdir -p -m 700 "$jobs/$live"
mv "$@" "$jobs/$live/"
# the main process only: a runner that gets SIGHUP stops its review
systemctl kill --kill-whom=main --signal=SIGHUP "leveret@$live.service"
