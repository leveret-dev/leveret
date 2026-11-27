#!/bin/sh
# One-time developer setup: pin Worktrunk worktrees to the sibling
# .<repo>_worktrees root.
#
# Run once after cloning:
#   sh scripts/setup-hooks.sh

set -eu

script_dir=$(CDPATH='' cd "$(dirname "$0")" && pwd -P)

sh "$script_dir/agent/configure-worktrunk.sh" || printf 'worktrunk config not updated\n' >&2
