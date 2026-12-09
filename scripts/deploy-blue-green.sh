#!/bin/sh
# Blue/green deploy of the Leveret App server, run as root on its host (docs/app.md, "Blue/green deploys"):
# builds the idle instance, starts and health-checks it, points the public endpoint at it, then drains the live one.
# Usage: deploy-blue-green.sh [git-ref]   (default: origin/main)
set -eu

ref=${1:-origin/main}
root=${LEVERET_INSTALL_ROOT:-/opt}
# one deploy at a time: two would both pick the same idle instance (a lock left by a killed deploy goes at reboot)
lock=${LEVERET_DEPLOY_LOCK:-/run/leveret-deploy.lock}
if ! mkdir "$lock" 2>/dev/null; then
  echo "deploy: another deploy holds $lock; remove it if none runs" >&2
  exit 1
fi
# the port the public endpoint points at, empty when the Funnel cannot tell
funnel_port() { tailscale funnel status 2>/dev/null | sed -n 's/.*127\.0\.0\.1:\(809[01]\).*/\1/p' | head -n 1; }
# an exit, a signal included, stops the instance this deploy started unless the endpoint already points at it (a
# signal can land while the switch runs): the next deploy needs it inactive. An unknown target leaves it running.
cleanup() {
  if [ -n "$started" ]; then
    target=$(funnel_port || true)
    if [ -n "$target" ] && [ "$target" != "$idle" ]; then
      systemctl disable --quiet "leveret@$idle" || true
      systemctl stop "leveret@$idle" || true
    fi
  fi
  rmdir "$lock"
}
started=
trap cleanup EXIT
# sh runs no EXIT trap when a signal kills it: exit instead, so an interrupted deploy releases the lock
trap 'exit 130' INT TERM HUP
# the live instance is the one the public endpoint points at
live=$(funnel_port)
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
started=1
systemctl start "leveret@$idle"
tries=0
until curl -fsS -m 2 -o /dev/null "http://127.0.0.1:$idle/"; do
  tries=$((tries + 1))
  if [ "$tries" -ge 30 ]; then
    echo "deploy: leveret@$idle failed its health check; leveret@$live stays live" >&2
    exit 1
  fi
  sleep 1
done

# the new instance starts at boot before the endpoint points at it, the old one stops starting once it no longer does
systemctl enable --quiet "leveret@$idle"
echo "deploy: switching the public endpoint to port $idle"
if ! tailscale funnel --bg "$idle"; then
  echo "deploy: switching the public endpoint failed; leveret@$live stays live" >&2
  exit 1
fi
# switched: this instance is the live one now
started=
systemctl disable --quiet "leveret@$live"
# its running reviews finish; its unit's ExecStopPost (handover-journal.sh) then hands what it journaled to the live one
echo "deploy: draining leveret@$live"
systemctl stop --no-block "leveret@$live"
