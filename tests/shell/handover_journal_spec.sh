#shellcheck shell=sh
# scripts/handover-journal.sh: unfinished jobs move from a stopped instance's journal to the one that runs.

Describe 'scripts/handover-journal.sh'
  setup() {
    fake=$(mktemp -d)
    mkdir -p "$fake/bin" "$fake/data/jobs/8090" "$fake/data/jobs/8091"
    # systemctl reports the peer's state from $fake/state and logs every other call
    printf '#!/bin/sh\n[ "$1" = is-active ] && { cat "%s/state"; grep -qx active "%s/state" || exit 3; exit 0; }\necho "systemctl $*" >> "%s/calls"\n' "$fake" "$fake" "$fake" > "$fake/bin/systemctl"
    # only the port named in $fake/healthy answers
    printf '#!/bin/sh\ncase "$*" in *"127.0.0.1:$(cat "%s/healthy" 2>/dev/null)/"*) exit 0 ;; esac\nexit 7\n' "$fake" > "$fake/bin/curl"
    printf '#!/bin/sh\nexit 0\n' > "$fake/bin/sleep"
    chmod +x "$fake/bin/"*
    echo 8091 > "$fake/healthy"
    echo '{}' > "$fake/data/jobs/8090/a.json"
    echo '{}' > "$fake/data/jobs/8090/b.json.tmp"
    echo '{}' > "$fake/data/jobs/8091/c.json"
  }
  cleanup() { rm -rf "$fake"; }
  handover() { env PATH="$fake/bin:$PATH" LEVERET_DATA="$fake/data" /bin/sh scripts/handover-journal.sh "$@"; }
  BeforeEach 'setup'
  AfterEach 'cleanup'

  It 'on stop, moves the jobs to a running peer and signals its main process'
    echo active > "$fake/state"
    When run handover 8090 stop
    The status should be success
    The path "$fake/data/jobs/8091/a.json" should be file
    The path "$fake/data/jobs/8090/a.json" should not be exist
    The path "$fake/data/jobs/8090/b.json.tmp" should be file
    The contents of file "$fake/calls" should equal 'systemctl kill --kill-whom=main --signal=SIGHUP leveret@8091.service'
  End

  It 'on stop, moves the jobs to a peer still starting but signals it only once it answers'
    echo activating > "$fake/state"
    : > "$fake/healthy"
    When run handover 8090 stop
    The status should be success
    The path "$fake/data/jobs/8091/a.json" should be file
    The error should include 'does not answer'
    The path "$fake/calls" should not be exist
  End

  It 'on stop, keeps the jobs when the peer is not running'
    echo deactivating > "$fake/state"
    When run handover 8090 stop
    The status should be success
    The path "$fake/data/jobs/8090/a.json" should be file
    The path "$fake/calls" should not be exist
  End

  It 'on start, takes over the jobs of a stopped peer without signalling anyone'
    echo inactive > "$fake/state"
    When run handover 8091 start
    The status should be success
    The path "$fake/data/jobs/8091/a.json" should be file
    The path "$fake/data/jobs/8091/c.json" should be file
    The path "$fake/data/jobs/8090/a.json" should not be exist
    The path "$fake/calls" should not be exist
  End

  It 'on start, leaves a running peer its jobs'
    echo active > "$fake/state"
    When run handover 8091 start
    The status should be success
    The path "$fake/data/jobs/8090/a.json" should be file
  End

  It 'refuses a port it does not manage'
    When run handover 9000 stop
    The status should equal 1
    The error should include 'port 9000'
  End
End
