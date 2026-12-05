#!/bin/sh
# Builds the harness image. The tag matches LEVERET_IMAGE in src/runner/container.ts.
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
"$runtime" build -t leveret-harness:2 "$(dirname "$0")"
