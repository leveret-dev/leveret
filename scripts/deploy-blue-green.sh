#!/bin/sh
# Blue/green deploy of the Leveret App server, run as root on its host (docs/app.md, "Blue/green deploys"):
# builds the idle instance, starts and health-checks it, points the public endpoint at it, then drains the live one.
# Usage: deploy-blue-green.sh [git-ref]   (default: origin/main)
set -eu

ref=${1:-origin/main}
root=${LEVERET_INSTALL_ROOT:-/opt}
# the live instance is the one the public endpoint points at
live=$(tailscale funnel status | sed -n 's/.*127\.0\.0\.1:\(809[01]\).*/\1/p' | head -n 1)
case $live in
  8090) idle=8091 ;;
  8091) idle=8090 ;;
  *) echo "deploy: the Funnel points at neither port 8090 nor 8091" >&2; exit 1 ;;
esac
dir=$root/leveret-$idle
# a previous deploy's drain of this instance still runs reviews from its checkout: never rebuild under them
state=$(systemctl is-active "leveret@$idle" || true)
case $state in
  inactive|failed|unknown) ;;
  *) echo "deploy: leveret@$idle is $state (a previous deploy's drain?); retry once it has stopped" >&2; exit 1 ;;
esac

echo "deploy: building $ref in $dir"
git -C "$dir" fetch --quiet origin
git -C "$dir" checkout --quiet --detach "$ref"
(cd "$dir" && npm ci --silent && npm run -s build)

echo "deploy: starting leveret@$idle"
systemctl start "leveret@$idle"
tries=0
until curl -fsS -m 2 -o /dev/null "http://127.0.0.1:$idle/"; do
  tries=$((tries + 1))
  if [ "$tries" -ge 30 ]; then
    echo "deploy: leveret@$idle failed its health check; leveret@$live stays live" >&2
    systemctl stop "leveret@$idle"
    exit 1
  fi
  sleep 1
done

echo "deploy: switching the public endpoint to port $idle"
tailscale funnel --bg "$idle"
# only the live instance starts at boot: two starting together would both resume the same jobs
systemctl enable --quiet "leveret@$idle"
systemctl disable --quiet "leveret@$live"
# its running reviews finish; the unit's ExecStopPost (handover-journal.sh) then hands what it journaled to the live one
echo "deploy: draining leveret@$live"
systemctl stop --no-block "leveret@$live"
