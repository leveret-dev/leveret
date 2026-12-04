#shellcheck shell=sh
# container/build.sh: picks the container runtime as the runner does (podman, then docker,
# LEVERET_CONTAINER_RUNTIME overriding), so the images land where the runner looks for them.

Describe 'container/build.sh runtime'
  setup() {
    fake=$(mktemp -d)
    mkdir "$fake/both" "$fake/docker"
    for name in podman docker; do
      printf '#!/bin/sh\necho "%s $*"\n' "$name" > "$fake/both/$name"
      chmod +x "$fake/both/$name"
    done
    cp "$fake/both/docker" "$fake/docker/docker"
    for dir in both docker; do ln -s "$(command -v dirname)" "$fake/$dir/dirname"; done
  }
  cleanup() { rm -rf "$fake"; }
  # The default selection, whatever runtime the caller's environment names.
  build_default() { (unset LEVERET_CONTAINER_RUNTIME; PATH=$1 /bin/sh container/build.sh codex); }
  BeforeEach 'setup'
  AfterEach 'cleanup'

  It 'prefers podman'
    When run build_default "$fake/both"
    The output should start with 'podman build --target codex -t leveret-codex:2'
  End

  It 'falls back to docker'
    When run build_default "$fake/docker"
    The output should start with 'docker build --target codex -t leveret-codex:2'
  End

  It 'honours LEVERET_CONTAINER_RUNTIME'
    When run env PATH="$fake/both" LEVERET_CONTAINER_RUNTIME=docker /bin/sh container/build.sh codex
    The output should start with 'docker build --target codex'
  End

  It 'refuses an unknown runtime'
    When run env PATH="$fake/both" LEVERET_CONTAINER_RUNTIME=lxc /bin/sh container/build.sh codex
    The status should equal 2
    The error should include 'docker or podman'
  End

  It 'fails without a runtime'
    When run build_default "$fake"
    The status should equal 1
    The error should include 'install Podman or Docker'
  End
End
