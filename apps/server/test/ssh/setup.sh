#!/usr/bin/env bash
# Build and start the SSH SiLK host for apps/server/test/ssh.test.ts.
#   apps/server/test/ssh/setup.sh [up|down]
# Uses `sg docker -c` when the current shell is not in the docker group.
set -euo pipefail
HERE=$(cd "$(dirname "$0")" && pwd)
REPO=$(cd "$HERE/../../../.." && pwd)
IMAGE=flowbat-b-silk-ssh
NAME=flowbat-b-silk-ssh
PORT=${FLOWBAT_TEST_SSH_PORT:-2522}
KEYDIR=${FLOWBAT_TEST_SSH_KEYDIR:-/tmp/flowbat-b-ssh}
SILK_SRC=${SILK_SRC_DIR:-$HOME/src/silk-src}

docker_() {
  if docker info >/dev/null 2>&1; then docker "$@"; else sg docker -c "docker $(printf '%q ' "$@")"; fi
}

case "${1:-up}" in
  up)
    mkdir -p "$KEYDIR" && chmod 700 "$KEYDIR"
    [[ -f "$KEYDIR/id_ed25519" ]] || ssh-keygen -q -t ed25519 -N '' -f "$KEYDIR/id_ed25519"
    docker_ buildx build -t "$IMAGE" \
      --build-context support="$REPO/support" \
      --build-context silksrc="$SILK_SRC" \
      --build-context data=/data \
      "$HERE"
    docker_ rm -f "$NAME" >/dev/null 2>&1 || true
    docker_ run -d --name "$NAME" -p "127.0.0.1:$PORT:22" \
      -v "$KEYDIR/id_ed25519.pub:/authorized_keys:ro" "$IMAGE" >/dev/null
    for _ in $(seq 1 30); do
      if ssh -o StrictHostKeyChecking=no -o UserKnownHostsFile=/dev/null -o LogLevel=error \
           -i "$KEYDIR/id_ed25519" -p "$PORT" silk@127.0.0.1 rwfilter --version >/dev/null 2>&1; then
        echo "ready: silk@127.0.0.1:$PORT, key $KEYDIR/id_ed25519"
        exit 0
      fi
      sleep 1
    done
    echo "ssh host did not come up" >&2
    exit 1
    ;;
  down)
    docker_ rm -f "$NAME" >/dev/null 2>&1 || true
    ;;
  *) echo "usage: $0 [up|down]" >&2; exit 2 ;;
esac
