#!/usr/bin/env bash
# Runs the whole e2e suite including 3.12 (SSH mode) against the container
# flowbat-b-silk-ssh (apps/server/test/ssh/setup.sh); removes it afterwards.
#   test/e2e/run-ssh.sh [playwright args]
set -uo pipefail
ROOT=$(cd "$(dirname "$0")/../.." && pwd)
SETUP="$ROOT/apps/server/test/ssh/setup.sh"
"$SETUP" up || exit 1
export FLOWBAT_SSH_HOST=127.0.0.1 FLOWBAT_SSH_PORT=${FLOWBAT_TEST_SSH_PORT:-2522} FLOWBAT_SSH_USER=silk
export FLOWBAT_SSH_TEMP=${FLOWBAT_SSH_TEMP:-/tmp} # must exist on the SSH host
export FLOWBAT_SSH_KEY=${FLOWBAT_TEST_SSH_KEYDIR:-/tmp/flowbat-b-ssh}/id_ed25519
cd "$ROOT/apps/web" && npm run e2e -- "$@"
status=$?
"$SETUP" down
exit $status
