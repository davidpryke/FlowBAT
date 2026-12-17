#!/usr/bin/env bash
# install_flowbat_ubuntu.sh: install FlowBAT 2 (Plan B: Fastify API + Vue SPA)
# on Ubuntu 26.04 (also 24.04) as a systemd service.
#
#   1. SiLK via support/silk-build.sh (optional)
#   2. MongoDB 8 in Docker via support/mongo-docker.sh (optional)
#   3. Node.js >= 22.12 from Ubuntu's own `nodejs` package
#   4. npm ci && npm run build, then install the runtime into /opt/flowbat
#   5. /etc/flowbat/flowbat.env (SESSION_SECRET generated once), /etc/flowbat/identity (ssh key)
#   6. flowbat.service (After=docker.service), enabled and started
#   7. HTTPS via support/flowbat_https.sh (optional; FlowBAT then binds 127.0.0.1)
#
# Non-interactive and idempotent. Run with --help for usage; --dry-run prints
# every action without changing anything.
set -euo pipefail

SCRIPT_DIR=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
SOURCE_DIR=$(cd "$SCRIPT_DIR/.." && pwd)
PREFIX=/opt/flowbat
SERVICE_USER=flowbat
ETC_DIR=/etc/flowbat
PORT=1800
HOST=""
BASE_URL=""
MAIL_URL=""
MONGO_URL=""
SILK_MODE=skip          # skip | analysis | sensor
SILK_INTERFACE=""
SILK_SRC=""
WITH_MONGO=1
HTTPS_NAME=""
CERTBOT_EMAIL=""
USE_CERTBOT=0
DRY_RUN=0
START=1
MIN_NODE_MAJOR=22
MIN_NODE_MINOR=12

usage() {
  cat <<USAGE
Usage: sudo $0 [OPTIONS]

Install FlowBAT 2 (Fastify + Vue) from this source tree into $PREFIX.

SiLK (Track C, support/silk-build.sh):
  --silk-analysis          Build SiLK analysis tools (FlowBAT SSH mode or copied data).
  --silk-sensor IFACE      Build SiLK + YAF and collect on IFACE (single-box install).
  --silk-src DIR           Use already downloaded SiLK/YAF/libfixbuf tarballs.
                           (Default: SiLK is not touched; install it first or use SSH mode.)
MongoDB (support/mongo-docker.sh):
  --mongo-url URL          Use an existing MongoDB instead of the Docker container.
                           (Default: run MongoDB 8 in Docker with mongo-docker.sh and use
                           mongodb://127.0.0.1:27017/flowbat?replicaSet=rs0&directConnection=true)
FlowBAT:
  --prefix DIR             Install directory (default: $PREFIX).
  --user NAME              Service user, created if missing (default: $SERVICE_USER).
  --port N                 Listen port (default: $PORT).
  --host ADDR              Listen address (default: 127.0.0.1 with --https, else 0.0.0.0).
  --base-url URL           Public URL used in e-mails (default: derived).
  --mail-url URL           SMTP URL for nodemailer, e.g. smtp://user%40example.org:pw@smtp.example.org:587
HTTPS (support/flowbat_https.sh):
  --https SERVER_NAME      nginx reverse proxy with a self-signed certificate.
  --certbot SERVER_NAME    nginx reverse proxy with a Let's Encrypt certificate.
  --email ADDR             Contact address for --certbot.
Other:
  --no-start               Install and enable the service, but do not start it.
  --dry-run                Print what would be done; change nothing.
  -h, --help               Show this help.

Re-running upgrades the code in place and keeps $ETC_DIR/flowbat.env (and its
SESSION_SECRET), the ssh key and the database.
USAGE
}

c_info=""; c_warn=""; c_off=""
if [[ -t 1 ]] && command -v tput >/dev/null 2>&1 && tput setaf 1 >/dev/null 2>&1; then
  c_info=$(tput setaf 6); c_warn=$(tput setaf 3); c_off=$(tput sgr0)
fi
info() { printf '%s==> %s%s\n' "$c_info" "$*" "$c_off"; }
warn() { printf '%sWARNING: %s%s\n' "$c_warn" "$*" "$c_off" >&2; }
die() { printf 'ERROR: %s\n' "$*" >&2; exit 1; }

# run CMD...: execute, or print it in --dry-run mode.
run() {
  if (( DRY_RUN )); then
    printf '   [dry-run] %s\n' "$(printf '%q ' "$@")"
  else
    "$@"
  fi
}

# write_file PATH MODE OWNER CONTENT: atomic write (or print in --dry-run mode).
write_file() {
  local path=$1 mode=$2 owner=$3 content=$4
  if (( DRY_RUN )); then
    printf '   [dry-run] write %s (mode %s, owner %s):\n' "$path" "$mode" "$owner"
    printf '%s\n' "$content" | sed 's/^/      | /; s/\(SESSION_SECRET=\).*/\1<generated>/'
    return
  fi
  local tmp
  tmp=$(mktemp "$path.XXXXXX")
  printf '%s\n' "$content" > "$tmp"
  chmod "$mode" "$tmp"
  chown "$owner" "$tmp"
  mv -f "$tmp" "$path"
}

# -------------------------------------------------------------------- options
while [[ $# -gt 0 ]]; do
  case "$1" in
    --silk-analysis) SILK_MODE=analysis ;;
    --silk-sensor) SILK_MODE=sensor; SILK_INTERFACE=${2:?--silk-sensor needs an interface}; shift ;;
    --silk-src) SILK_SRC=${2:?}; shift ;;
    --mongo-url) MONGO_URL=${2:?}; WITH_MONGO=0; shift ;;
    --prefix) PREFIX=${2:?}; shift ;;
    --user) SERVICE_USER=${2:?}; shift ;;
    --port) PORT=${2:?}; shift ;;
    --host) HOST=${2:?}; shift ;;
    --base-url) BASE_URL=${2:?}; shift ;;
    --mail-url) MAIL_URL=${2:?}; shift ;;
    --https) HTTPS_NAME=${2:?}; shift ;;
    --certbot) HTTPS_NAME=${2:?}; USE_CERTBOT=1; shift ;;
    --email) CERTBOT_EMAIL=${2:?}; shift ;;
    --no-start) START=0 ;;
    --dry-run) DRY_RUN=1 ;;
    -h|--help) usage; exit 0 ;;
    *) die "unknown option: $1 (see --help)" ;;
  esac
  shift
done

if ! [[ "$PORT" =~ ^[0-9]+$ ]] || (( PORT < 1 || PORT > 65535 )); then die "invalid --port: $PORT"; fi
[[ "$SERVICE_USER" =~ ^[a-z_][a-z0-9_-]{0,31}$ ]] || die "invalid --user: $SERVICE_USER"
[[ "$PREFIX" == /* ]] || die "--prefix must be absolute"
[[ -z "$HTTPS_NAME" || "$HTTPS_NAME" =~ ^[A-Za-z0-9.-]+$ ]] || die "invalid server name: $HTTPS_NAME"
if [[ -z "$HOST" ]]; then
  if [[ -n "$HTTPS_NAME" ]]; then HOST=127.0.0.1; else HOST=0.0.0.0; fi
fi
if [[ -z "$BASE_URL" ]]; then
  if [[ -n "$HTTPS_NAME" ]]; then BASE_URL="https://$HTTPS_NAME"
  else BASE_URL="http://$(hostname -f 2>/dev/null || hostname):$PORT"; fi
fi
[[ -n "$MONGO_URL" ]] || MONGO_URL='mongodb://127.0.0.1:27017/flowbat?replicaSet=rs0&directConnection=true'

if (( ! DRY_RUN )) && [[ $EUID -ne 0 ]]; then
  die "run as root (sudo $0 ...), or try --dry-run"
fi
(( DRY_RUN )) && info "DRY RUN: nothing will be changed"
[[ -f "$SOURCE_DIR/package.json" && -d "$SOURCE_DIR/apps/server" ]] || die "$SOURCE_DIR is not a FlowBAT 2 source tree"
# shellcheck source=/dev/null
. /etc/os-release 2>/dev/null || true
[[ "${ID:-}" == ubuntu ]] || warn "this installer targets Ubuntu; detected ${PRETTY_NAME:-unknown}"

# -------------------------------------------------------------------- 1. SiLK
if [[ "$SILK_MODE" != skip ]]; then
  info "Building SiLK ($SILK_MODE) with support/silk-build.sh"
  args=()
  if [[ "$SILK_MODE" == sensor ]]; then args+=(--sensor --interface "$SILK_INTERFACE"); else args+=(--analysis-only); fi
  [[ -n "$SILK_SRC" ]] && args+=(--src-dir "$SILK_SRC")
  run bash "$SCRIPT_DIR/silk-build.sh" "${args[@]}"
elif ! command -v rwfilter >/dev/null 2>&1; then
  warn "SiLK (rwfilter) is not installed here; use SSH mode or re-run with --silk-analysis / --silk-sensor IFACE"
fi

# -------------------------------------------------------------------- 2. MongoDB
if (( WITH_MONGO )); then
  if ! command -v docker >/dev/null 2>&1; then
    info "Installing Docker (docker.io) for MongoDB"
    run apt-get update
    run env DEBIAN_FRONTEND=noninteractive apt-get install -y docker.io
    run systemctl enable --now docker
  fi
  info "Starting MongoDB 8 in Docker with support/mongo-docker.sh"
  run bash "$SCRIPT_DIR/mongo-docker.sh"
fi

# -------------------------------------------------------------------- 3. Node.js
node_ok() {
  command -v node >/dev/null 2>&1 || return 1
  local v major minor
  v=$(node -p 'process.versions.node' 2>/dev/null) || return 1
  major=${v%%.*}; minor=${v#*.}; minor=${minor%%.*}
  (( major > MIN_NODE_MAJOR || (major == MIN_NODE_MAJOR && minor >= MIN_NODE_MINOR) ))
}
if ! node_ok; then
  info "Installing Node.js and npm from Ubuntu"
  run apt-get update
  run env DEBIAN_FRONTEND=noninteractive apt-get install -y nodejs npm
  if (( ! DRY_RUN )) && ! node_ok; then
    die "Node.js >= $MIN_NODE_MAJOR.$MIN_NODE_MINOR is required (Ubuntu 26.04 ships it). Install a newer one, e.g. from https://github.com/nodesource/distributions, and re-run."
  fi
fi
for pkg in openssh-client openssl curl rsync; do
  if ! dpkg -s "$pkg" >/dev/null 2>&1; then
    run env DEBIAN_FRONTEND=noninteractive apt-get install -y "$pkg"
  fi
done
NODE_BIN=$(command -v node || echo /usr/bin/node)
info "Node.js $(node --version 2>/dev/null || echo '(to be installed)') at $NODE_BIN"

# -------------------------------------------------------------------- 4. build and install
if ! id "$SERVICE_USER" >/dev/null 2>&1; then
  info "Creating system user $SERVICE_USER"
  run useradd --system --home-dir /var/lib/flowbat --shell /usr/sbin/nologin "$SERVICE_USER"
fi

BUILD_DIR=$(mktemp -d /tmp/flowbat-build.XXXXXX)
trap 'rm -rf "$BUILD_DIR"' EXIT
info "Building in $BUILD_DIR (npm ci && npm run build)"
run cp -a "$SOURCE_DIR/package.json" "$SOURCE_DIR/package-lock.json" "$SOURCE_DIR/tsconfig.base.json" "$BUILD_DIR/"
run mkdir -p "$BUILD_DIR/apps" "$BUILD_DIR/packages"
for ws in packages/core apps/server apps/web; do
  run rsync -a --exclude node_modules --exclude dist --exclude coverage "$SOURCE_DIR/$ws/" "$BUILD_DIR/$ws/"
done
run sh -c "cd '$BUILD_DIR' && npm ci --no-audit --no-fund && npm run build"

info "Installing the runtime into $PREFIX"
run mkdir -p "$PREFIX"
# Only what runs in production: manifests, built output, e-mail templates.
for f in package.json package-lock.json; do run cp -a "$BUILD_DIR/$f" "$PREFIX/$f"; done
for d in packages/core apps/server apps/web; do run mkdir -p "$PREFIX/$d"; run cp -a "$BUILD_DIR/$d/package.json" "$PREFIX/$d/"; done
run rsync -a --delete "$BUILD_DIR/packages/core/dist/" "$PREFIX/packages/core/dist/"
run rsync -a --delete "$BUILD_DIR/apps/server/dist/" "$PREFIX/apps/server/dist/"
run rsync -a --delete "$BUILD_DIR/apps/server/templates/" "$PREFIX/apps/server/templates/"
run rsync -a --delete "$BUILD_DIR/apps/web/dist/" "$PREFIX/apps/web/dist/"
run sh -c "cd '$PREFIX' && npm ci --omit=dev --no-audit --no-fund --workspace=@flowbat/core --workspace=@flowbat/server"
run chown -R root:root "$PREFIX"

# -------------------------------------------------------------------- 5. configuration
run mkdir -p "$ETC_DIR"
run chmod 750 "$ETC_DIR"
run chown "root:$SERVICE_USER" "$ETC_DIR"
ENV_FILE="$ETC_DIR/flowbat.env"
SECRET=""
if [[ -f "$ENV_FILE" ]]; then
  SECRET=$(sed -n 's/^SESSION_SECRET=//p' "$ENV_FILE" | head -n1)
fi
if [[ ${#SECRET} -lt 32 ]]; then
  info "Generating SESSION_SECRET"
  SECRET=$(openssl rand -hex 32)
else
  info "Keeping the existing SESSION_SECRET"
fi
write_file "$ENV_FILE" 640 "root:$SERVICE_USER" "# FlowBAT 2 settings (read by flowbat.service). Re-running the installer rewrites
# this file but keeps SESSION_SECRET.
PORT=$PORT
HOST=$HOST
BASE_URL=$BASE_URL
MONGO_URL=$MONGO_URL
SESSION_SECRET=$SECRET
MAIL_URL=$MAIL_URL
FLOWBAT_SSH_IDENTITY=$ETC_DIR/identity
FLOWBAT_DOWNLOAD_DIR=/var/lib/flowbat/downloads
FLOWBAT_WEB_DIST=$PREFIX/apps/web/dist
LOG_LEVEL=info"

if [[ ! -f "$ETC_DIR/identity" ]]; then
  info "Generating the SSH key FlowBAT uses in SSH mode ($ETC_DIR/identity)"
  run ssh-keygen -q -t ed25519 -N '' -C "flowbat@$(hostname)" -f "$ETC_DIR/identity"
  run chown "$SERVICE_USER:$SERVICE_USER" "$ETC_DIR/identity" "$ETC_DIR/identity.pub"
  run chmod 600 "$ETC_DIR/identity"
fi
run install -d -o "$SERVICE_USER" -g "$SERVICE_USER" -m 750 /var/lib/flowbat /var/lib/flowbat/downloads /var/lib/flowbat/tmp

# -------------------------------------------------------------------- 6. systemd
AFTER=""
(( WITH_MONGO )) && AFTER="docker.service"
UNIT=$(sed -e "s|@PREFIX@|$PREFIX|g" -e "s|@USER@|$SERVICE_USER|g" -e "s|@NODE@|$NODE_BIN|g" -e "s|@AFTER@|$AFTER|g" \
  "$SCRIPT_DIR/flowbat.service")
write_file /etc/systemd/system/flowbat.service 644 root:root "$UNIT"
run systemctl daemon-reload
if (( START )); then
  run systemctl enable flowbat
  run systemctl restart flowbat
else
  run systemctl enable flowbat
fi

# -------------------------------------------------------------------- 7. HTTPS
if [[ -n "$HTTPS_NAME" ]]; then
  info "Setting up nginx HTTPS with support/flowbat_https.sh"
  https=()
  if (( USE_CERTBOT )); then
    https+=(--certbot "$HTTPS_NAME")
    [[ -n "$CERTBOT_EMAIL" ]] && https+=(--email "$CERTBOT_EMAIL")
  else
    https+=(--server-name "$HTTPS_NAME")
  fi
  run bash "$SCRIPT_DIR/flowbat_https.sh" "${https[@]}" --upstream "127.0.0.1:$PORT"
fi

# -------------------------------------------------------------------- check
if (( START && ! DRY_RUN )); then
  info "Waiting for FlowBAT on 127.0.0.1:$PORT"
  ok=0
  for _ in $(seq 1 60); do
    if curl -fsS "http://127.0.0.1:$PORT/api/health" >/dev/null 2>&1; then ok=1; break; fi
    sleep 1
  done
  (( ok )) || die "FlowBAT did not answer; see: journalctl -u flowbat -e"
fi

(( DRY_RUN )) && info "Dry run finished: nothing was changed. Without --dry-run the result would be:"
cat <<DONE

FlowBAT is installed.
  URL:          $BASE_URL
  Service:      systemctl status flowbat   (logs: journalctl -u flowbat)
  Settings:     $ENV_FILE
  SSH mode key: $ETC_DIR/identity.pub  (add it to ~/.ssh/authorized_keys on the SiLK host)
Open the URL to create the first admin account. In the setup form use, for a
local SiLK repository: site config /data/silk.conf, data root /data and temp
dir /var/lib/flowbat/tmp.
DONE
