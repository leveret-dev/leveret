#!/bin/sh
# Builds the harness images: all of them, or the ones named (claude, codex, grok, antigravity).
# The tags match LEVERET_IMAGES in src/runner/container.ts.
# Runtime: LEVERET_CONTAINER_RUNTIME (docker or podman), else podman, else docker, as the runner picks it.
set -eu

if [ -n "${LEVERET_CONTAINER_RUNTIME:-}" ]; then
  runtime=$LEVERET_CONTAINER_RUNTIME
  case $runtime in
    docker|podman) ;;
    *) echo "LEVERET_CONTAINER_RUNTIME must be docker or podman, not $runtime" >&2; exit 2 ;;
  esac
elif command -v podman >/dev/null 2>&1; then
  runtime=podman
elif command -v docker >/dev/null 2>&1; then
  runtime=docker
else
  echo "No container runtime found: install Podman or Docker" >&2
  exit 1
fi
dir=$(dirname "$0")
[ "$#" -gt 0 ] || set -- claude codex grok antigravity

for harness in "$@"; do
  case $harness in
    claude) tag=leveret-claude:1 ;;
    codex) tag=leveret-codex:1 ;;
    grok) tag=leveret-grok:1 ;;
    antigravity) tag=leveret-antigravity:1 ;;
    *) echo "unknown harness: $harness (claude, codex, grok or antigravity)" >&2; exit 2 ;;
  esac
  "$runtime" build --target "$harness" -t "$tag" "$dir"
done
