#shellcheck shell=sh
# scripts/handover-journal.sh: a stopped instance's unfinished jobs move to the live instance, which is told to run them.

Describe 'scripts/handover-journal.sh'
  setup() {
    fake=$(mktemp -d)
    mkdir -p "$fake/bin" "$fake/data/jobs/8090"
    printf '#!/bin/sh\nprintf "|-- / proxy http://127.0.0.1:%%s\\n" "$(cat "%s/live")"\n' "$fake" > "$fake/bin/tailscale"
    printf '#!/bin/sh\necho "systemctl $*" >> "%s/calls"\n' "$fake" > "$fake/bin/systemctl"
    chmod +x "$fake/bin/"*
    echo 8091 > "$fake/live"
    echo '{}' > "$fake/data/jobs/8090/a.json"
    echo '{}' > "$fake/data/jobs/8090/b.json.tmp"
    mkdir "$fake/data/jobs/8091"
    echo '{}' > "$fake/data/jobs/8091/c.json"
  }
  cleanup() { rm -rf "$fake"; }
  handover() { env PATH="$fake/bin:$PATH" LEVERET_DATA="$fake/data" /bin/sh scripts/handover-journal.sh "$@"; }
  BeforeEach 'setup'
  AfterEach 'cleanup'

  It 'moves the entries of a stopped peer to the live instance and signals its main process'
    When run handover 8090
    The status should be success
    The path "$fake/data/jobs/8091/a.json" should be file
    The path "$fake/data/jobs/8090/a.json" should not be exist
    The path "$fake/data/jobs/8090/b.json.tmp" should be file
    The contents of file "$fake/calls" should equal 'systemctl kill --kill-whom=main --signal=SIGHUP leveret@8091.service'
  End

  It 'leaves the entries of the live instance for its own restart'
    When run handover 8091
    The status should be success
    The path "$fake/data/jobs/8091/c.json" should be file
    The path "$fake/data/jobs/8090/c.json" should not be exist
    The path "$fake/calls" should not be exist
  End

  It 'signals nothing when there is nothing to hand over'
    rm "$fake/data/jobs/8090/a.json"
    When run handover 8090
    The status should be success
    The path "$fake/calls" should not be exist
  End
End
