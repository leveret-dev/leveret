#shellcheck shell=sh
# scripts/deploy-blue-green.sh: builds and starts the idle instance, switches the public endpoint only once that
# instance answers, then drains the live one.

Describe 'scripts/deploy-blue-green.sh'
  setup() {
    fake=$(mktemp -d)
    mkdir "$fake/bin" "$fake/leveret-8090" "$fake/leveret-8091"
    for name in git npm sleep; do
      printf '#!/bin/sh\necho "%s $*" >> "%s/calls"\n' "$name" "$fake" > "$fake/bin/$name"
    done
    # the Funnel points at the port in $fake/live; `funnel --bg` is only logged, or with $fake/switchterm switches
    # the endpoint and sends the deploy a TERM, as one landing while the switch runs would
    printf '#!/bin/sh\necho "tailscale $*" >> "%s/calls"\n[ "$2" = --bg ] && [ -e "%s/funnelfail" ] && exit 1\n[ "$2" = --bg ] && [ -e "%s/switchterm" ] && { echo "$3" > "%s/live"; kill -TERM $PPID; }\n[ "$2" = status ] && printf "https://leveret.example.ts.net (Funnel on)\\n|-- / proxy http://127.0.0.1:%%s\\n" "$(cat "%s/live")"\nexit 0\n' "$fake" "$fake" "$fake" "$fake" "$fake" > "$fake/bin/tailscale"
    # systemctl reports the idle instance's state from $fake/state, and like is-active exits 3 unless it is active
    printf '#!/bin/sh\necho "systemctl $*" >> "%s/calls"\n[ "$1" = is-active ] && { cat "%s/state"; grep -qx active "%s/state" || exit 3; }\nexit 0\n' "$fake" "$fake" "$fake" > "$fake/bin/systemctl"
    # only the port named in $fake/healthy answers
    # $fake/term makes the health check stop the deploy, as a TERM sent to it would
    printf '#!/bin/sh\necho "curl $*" >> "%s/calls"\n[ -e "%s/term" ] && kill -TERM $PPID\ncase "$*" in *"127.0.0.1:$(cat "%s/healthy" 2>/dev/null)/"*) exit 0 ;; esac\nexit 7\n' "$fake" "$fake" "$fake" > "$fake/bin/curl"
    chmod +x "$fake/bin/"*
    echo inactive > "$fake/state"
    echo 8090 > "$fake/live"
  }
  cleanup() { rm -rf "$fake"; }
  deploy() { env PATH="$fake/bin:$PATH" LEVERET_INSTALL_ROOT="$fake" LEVERET_DEPLOY_LOCK="$fake/lock" /bin/sh scripts/deploy-blue-green.sh "$@"; }
  BeforeEach 'setup'
  AfterEach 'cleanup'

  It 'deploys to the idle instance, switches to it once it answers, then drains the live one'
    echo 8091 > "$fake/healthy"
    When run deploy v1.2.3
    The status should be success
    The output should include 'switching the public endpoint to port 8091'
    The path "$fake/lock" should not be exist
    The contents of file "$fake/calls" should equal "tailscale funnel status
systemctl is-active leveret@8091
git -C $fake/leveret-8091 fetch --quiet origin
git -C $fake/leveret-8091 checkout --quiet --detach v1.2.3
npm ci --silent
npm run -s build
systemctl start leveret@8091
curl -fsS -m 2 -o /dev/null http://127.0.0.1:8091/
systemctl enable --quiet leveret@8091
tailscale funnel --bg 8091
systemctl disable --quiet leveret@8090
systemctl stop --no-block leveret@8090"
  End

  It 'deploys origin/main by default'
    echo 8091 > "$fake/healthy"
    When run deploy
    The status should be success
    The output should include 'building origin/main'
  End

  It 'keeps the live instance when the new one never answers'
    echo 8091 > "$fake/live"
    # only the live port answers
    echo 8091 > "$fake/healthy"
    When run deploy
    The status should equal 1
    The output should include 'starting leveret@8090'
    The error should include 'leveret@8090 failed its health check; leveret@8091 stays live'
    The contents of file "$fake/calls" should include 'systemctl stop leveret@8090'
    The contents of file "$fake/calls" should not include 'funnel --bg'
  End

  It 'keeps the live instance when the endpoint switch fails'
    echo 8091 > "$fake/healthy"
    : > "$fake/funnelfail"
    When run deploy
    The status should equal 1
    The output should include 'switching the public endpoint to port 8091'
    The error should include 'switching the public endpoint failed; leveret@8090 stays live'
    The contents of file "$fake/calls" should include 'systemctl disable --quiet leveret@8091
systemctl stop leveret@8091'
    The contents of file "$fake/calls" should not include 'leveret@8090'
  End

  It 'stops the instance it started when a signal ends the deploy before the switch'
    : > "$fake/term"
    When run deploy
    The status should equal 130
    The output should include 'starting leveret@8091'
    The path "$fake/lock" should not be exist
    The contents of file "$fake/calls" should include 'systemctl disable --quiet leveret@8091
systemctl stop leveret@8091'
    The contents of file "$fake/calls" should not include 'funnel --bg'
  End

  It 'keeps the new instance when a signal lands as the endpoint switches to it'
    echo 8091 > "$fake/healthy"
    : > "$fake/switchterm"
    When run deploy
    The status should equal 130
    The output should include 'switching the public endpoint to port 8091'
    The path "$fake/lock" should not be exist
    The contents of file "$fake/calls" should not include 'stop leveret@8091'
    The contents of file "$fake/calls" should not include 'disable --quiet leveret@8091'
  End

  It 'refuses to rebuild an instance that is still draining'
    echo deactivating > "$fake/state"
    When run deploy
    The status should equal 1
    The error should include 'leveret@8091 is deactivating'
    The contents of file "$fake/calls" should not include 'git'
  End

  It 'refuses while another deploy runs'
    mkdir "$fake/lock"
    When run deploy
    The status should equal 1
    The error should include 'another deploy holds'
    The path "$fake/calls" should not be exist
  End

  It 'refuses when the Funnel points elsewhere'
    echo 9000 > "$fake/live"
    When run deploy
    The status should equal 1
    The error should include 'neither port 8090 nor 8091'
  End
End
