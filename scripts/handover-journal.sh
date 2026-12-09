#!/bin/sh
# Moves unfinished jobs between the journals of the two blue/green instances (docs/app.md, "Blue/green deploys"), so
# none waits for the next deploy:
#   stop   (ExecStopPost): this stopped instance's jobs go to its peer when that one runs, which SIGHUP tells to run them
#   start  (ExecStartPre): a stopped peer's jobs (a power loss cut its stop short) come to this instance before it starts
# Usage: handover-journal.sh <port> <start|stop>
set -eu

port=$1
case $port in
  8090) peer=8091 ;;
  8091) peer=8090 ;;
  *) echo "handover: port $port is neither 8090 nor 8091" >&2; exit 1 ;;
esac
# the server's own default when the environment names no data directory (systemd sets no HOME without User=)
home=${HOME:-$(getent passwd "$(id -u)" | cut -d: -f6)}
jobs=${LEVERET_DATA:-$home/.leveret-app}/jobs
state=$(systemctl is-active "leveret@$peer" || true)
case $2 in
  start) case $state in inactive|failed|unknown) from=$peer to=$port ;; *) exit 0 ;; esac ;;
  # a draining peer only journals: its own stop hands everything on
  stop) case $state in active|activating|reloading) from=$port to=$peer ;; *) exit 0 ;; esac ;;
  *) echo "handover: $2 is neither start nor stop" >&2; exit 1 ;;
esac
set -- "$jobs/$from"/*.json
[ -e "$1" ] || exit 0
# shellcheck disable=SC2174 # jobs/ exists: only the receiving instance's own directory may be missing
mkdir -p -m 700 "$jobs/$to"
mv "$@" "$jobs/$to/"
# a starting instance resumes them itself
[ "$to" != "$port" ] || exit 0
# a running one on SIGHUP, once it answers: a peer still loading has no handler yet and would die of the signal
tries=0
until curl -fsS -m 2 -o /dev/null "http://127.0.0.1:$to/"; do
  tries=$((tries + 1))
  if [ "$tries" -ge 60 ]; then
    echo "handover: leveret@$to does not answer; its next start runs the jobs moved to it" >&2
    exit 0
  fi
  sleep 1
done
# to its main process only: a runner that gets SIGHUP stops its review
systemctl kill --kill-whom=main --signal=SIGHUP "leveret@$to.service"
