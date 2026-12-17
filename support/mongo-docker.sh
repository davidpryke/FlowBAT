#!/usr/bin/env bash
# mongo-docker.sh: run MongoDB 8 for FlowBAT in Docker as a single-node
# replica set (rs0) bound to 127.0.0.1, so the oplog / change streams are
# available. Idempotent: safe to re-run; an existing container and its data
# volume are reused.
#
# Run with --help for usage.

set -Eeuo pipefail

NAME="${MONGO_CONTAINER:-flowbat-mongo}"
VOLUME="${MONGO_VOLUME:-flowbat-mongo}"
IMAGE="${MONGO_IMAGE:-mongo:8}"
PORT="${MONGO_PORT:-27017}"
DB="${MONGO_DB:-flowbat}"
RS="rs0"
MIGRATE_FROM=""
MIGRATE_DB=""
DROP=0
INSTALL_DOCKER=1

usage() {
  cat <<EOF
Usage: sudo $0 [OPTIONS]

Start (or reuse) the '$NAME' MongoDB container for FlowBAT:
  $IMAGE, replica set $RS, published on 127.0.0.1:$PORT only,
  data in the named Docker volume '$VOLUME', restart=unless-stopped.

Options:
  --migrate-from DIR   Restore a mongodump of an old FlowBAT database into
                       database '$DB' (see "Migrating" below).
  --from-db NAME       Database name inside DIR (default: autodetect; old
                       installs used 'flowbat', 'meteor' for dev runs).
  --drop               With --migrate-from: drop existing collections before
                       restoring (mongorestore --drop).
  --db NAME            Target database name (default: $DB).
  --no-install         Do not apt-get install docker.io if docker is missing.
  -h, --help           Show this help.

Environment: MONGO_CONTAINER, MONGO_VOLUME, MONGO_IMAGE, MONGO_PORT, MONGO_DB.

On success it prints, for FlowBAT's environment file:
  MONGO_URL=mongodb://127.0.0.1:$PORT/$DB?replicaSet=$RS&directConnection=true
  MONGO_OPLOG_URL=mongodb://127.0.0.1:$PORT/local?replicaSet=$RS&directConnection=true

Migrating from an old FlowBAT (Meteor 1.x) box:
  1. On the OLD box, while its MongoDB is running, dump the database:
       production install (MongoDB on 27017, database 'flowbat'):
         mongodump --host 127.0.0.1 --port 27017 --db flowbat --out ~/flowbat-dump
       'meteor run' dev instance (MongoDB on app port + 1, database 'meteor'):
         mongodump --host 127.0.0.1 --port 1801 --db meteor --out ~/flowbat-dump
     Use the mongodump that matches the OLD server: on old Ubuntu boxes
       sudo apt-get install mongodb-clients
     Current MongoDB Database Tools (100.x) cannot connect to the MongoDB
     2.4-3.6 that 1.5.x installed or that 'meteor run' bundles (they need 4.2+).
  2. Copy ~/flowbat-dump to the new box, e.g. with scp -r.
  3. On the NEW box:
       sudo $0 --migrate-from ~/flowbat-dump [--drop]
  Stop FlowBAT while restoring. Users, queries, IP sets, tuples and config
  are kept; old Meteor password hashes keep working.
EOF
}

info() { printf '==> %s\n' "$*"; }
die()  { printf 'ERROR: %s\n' "$*" >&2; exit 1; }
trap 'die "failed at line $LINENO: $BASH_COMMAND"' ERR

while (($#)); do
  case "$1" in
    --migrate-from) MIGRATE_FROM=${2:?--migrate-from needs a directory}; shift ;;
    --migrate-from=*) MIGRATE_FROM=${1#*=} ;;
    --from-db) MIGRATE_DB=${2:?}; shift ;;
    --db) DB=${2:?}; shift ;;
    --drop) DROP=1 ;;
    --no-install) INSTALL_DOCKER=0 ;;
    -h|--help) usage; exit 0 ;;
    *) usage >&2; die "unknown argument: $1" ;;
  esac
  shift
done

# Use sudo for docker only when the caller cannot reach the daemon directly.
DOCKER=(docker)
if ! command -v docker >/dev/null 2>&1; then
  (( INSTALL_DOCKER )) || die "docker is not installed"
  info "Installing docker.io"
  if [[ $EUID -eq 0 ]]; then SUDO=(); else SUDO=(sudo); fi
  "${SUDO[@]}" env DEBIAN_FRONTEND=noninteractive apt-get update -qq
  "${SUDO[@]}" env DEBIAN_FRONTEND=noninteractive apt-get install -y -qq docker.io >/dev/null
  "${SUDO[@]}" systemctl enable --now docker >/dev/null 2>&1 || true
fi
if ! docker info >/dev/null 2>&1; then
  if [[ $EUID -ne 0 ]] && sudo -n docker info >/dev/null 2>&1; then
    DOCKER=(sudo docker)
  else
    die "cannot talk to the Docker daemon (run with sudo, or add your user to the 'docker' group)"
  fi
fi
dk() { "${DOCKER[@]}" "$@"; }

# mongosh inside the container, quiet.
msh() { dk exec "$NAME" mongosh --quiet --port 27017 "$@"; }

# --------------------------------------------------------------------------
# Container
# --------------------------------------------------------------------------
if dk container inspect "$NAME" >/dev/null 2>&1; then
  if [[ "$(dk container inspect -f '{{.State.Running}}' "$NAME")" != "true" ]]; then
    info "Starting existing container $NAME"
    dk start "$NAME" >/dev/null
  else
    info "Container $NAME is already running"
  fi
else
  info "Creating container $NAME ($IMAGE, volume $VOLUME, 127.0.0.1:$PORT)"
  dk volume create "$VOLUME" >/dev/null
  dk run -d --name "$NAME" --restart unless-stopped \
    -p "127.0.0.1:$PORT:27017" -v "$VOLUME:/data/db" \
    "$IMAGE" --replSet "$RS" --bind_ip_all >/dev/null
fi

info "Waiting for mongod"
for _ in $(seq 1 60); do
  if msh --eval 'db.adminCommand({ping:1}).ok' >/dev/null 2>&1; then break; fi
  sleep 1
done
msh --eval 'db.adminCommand({ping:1}).ok' >/dev/null || die "mongod did not come up; see: ${DOCKER[*]} logs $NAME"

# --------------------------------------------------------------------------
# Replica set (the member host is 127.0.0.1:27017, which is also the
# published host port by default, so clients on the host can connect with
# replicaSet=rs0).
# --------------------------------------------------------------------------
state=$(msh --eval 'try { rs.status().ok } catch (e) { e.codeName }' || true)
if [[ "$state" != "1" ]]; then
  info "Initiating replica set $RS"
  msh --eval "rs.initiate({_id: '$RS', members: [{_id: 0, host: '127.0.0.1:27017'}]})" >/dev/null
fi
for _ in $(seq 1 30); do
  [[ "$(msh --eval 'db.hello().isWritablePrimary' 2>/dev/null)" == "true" ]] && break
  sleep 1
done
[[ "$(msh --eval 'db.hello().isWritablePrimary')" == "true" ]] || die "replica set did not elect a primary"
info "Replica set $RS is PRIMARY ($(msh --eval 'db.version()'))"

# --------------------------------------------------------------------------
# Optional migration from an old FlowBAT mongodump
# --------------------------------------------------------------------------
if [[ -n "$MIGRATE_FROM" ]]; then
  [[ -d "$MIGRATE_FROM" ]] || die "no such directory: $MIGRATE_FROM"
  src="$MIGRATE_FROM"
  if [[ -n "$MIGRATE_DB" ]]; then
    src="$MIGRATE_FROM/$MIGRATE_DB"
  elif ! compgen -G "$MIGRATE_FROM/*.bson" >/dev/null; then
    for cand in flowbat meteor; do
      if [[ -d "$MIGRATE_FROM/$cand" ]]; then src="$MIGRATE_FROM/$cand"; break; fi
    done
  fi
  compgen -G "$src/*.bson" >/dev/null || die "no .bson files in $src (use --from-db NAME)"
  info "Restoring $src into database '$DB'"
  tmp="/tmp/flowbat-restore-$$"
  dk exec "$NAME" mkdir -p "$tmp"
  dk cp "$src/." "$NAME:$tmp/"
  args=(--quiet --port 27017 --db "$DB")
  (( DROP )) && args+=(--drop)
  dk exec "$NAME" mongorestore "${args[@]}" "$tmp"
  dk exec "$NAME" rm -rf "$tmp"
  info "Restored collections: $(msh "$DB" --eval 'db.getCollectionNames().join(", ")')"
fi

cat <<EOF

MongoDB for FlowBAT is ready.
MONGO_URL=mongodb://127.0.0.1:$PORT/$DB?replicaSet=$RS&directConnection=true
MONGO_OPLOG_URL=mongodb://127.0.0.1:$PORT/local?replicaSet=$RS&directConnection=true
EOF
