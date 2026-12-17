#!/usr/bin/env bash
# silk-build.sh: build and install CERT NetSA SiLK (and optionally YAF and
# libfixbuf) from source for FlowBAT on Ubuntu 24.04/26.04.
#
# Replaces the old silkonabox.sh, silkanalysisonly.sh and silkonaboxcentos6.sh.
# Non-interactive and idempotent: re-running it skips components that are
# already installed at the requested version and never clobbers existing
# /data configuration unless --force-config is given.
#
# Run with --help for usage.

set -Eeuo pipefail

# --------------------------------------------------------------------------
# Defaults. Pinned versions are used when release discovery fails. They were
# verified to build and run on Ubuntu 26.04 (2026-12-17).
# --------------------------------------------------------------------------
PINNED_LIBFIXBUF_VERSION="2.5.4"
PINNED_YAF_VERSION="2.20.3"
PINNED_SILK_VERSION="3.24.2"

# SHA-256 of the pinned tarballs. Downloads of a pinned version are checked
# against these; other (discovered or overridden) versions are only checked
# for being an intact gzip'd tar.
declare -A PINNED_SHA256=(
  # All three verified against official tools.netsa.cert.org downloads.
  ["silk-3.24.2.tar.gz"]="9ea9c1391f9c1ba14394af68b2bd7e66bf73b664c3cee342c5a39e5b13e45398"
  ["yaf-2.20.3.tar.gz"]="fb581317124a2a5064c17e211cc2a0226a41f606c2135a5a5c6f672ecf6e4c9f"
  ["libfixbuf-2.5.4.tar.gz"]="106b8e1e560928a4dc91d8264326bd2463767570d77417535964f450de1f972e"
)

RELEASES_URL="${SILK_RELEASES_URL:-https://tools.netsa.cert.org/releases}"
PREFIX="${SILK_PREFIX:-/usr/local}"
DATA_DIR="${SILK_DATA_DIR:-/data}"
WORK_DIR="${SILK_WORK_DIR:-/var/tmp/flowbat-silk-build}"
SRC_DIR="${SILK_SRC_DIR:-}"
LOG_FILE="${SILK_LOG_FILE:-/var/log/flowbat-silk-build.log}"
# default_jobs: nproc, capped so each cc1 (SiLK at -O3 peaks near 500 MB) has
# memory to spare; small VMs (e.g. 2 GB, 12 vCPU) otherwise hit the OOM killer.
default_jobs() {
  local cpus mem_kb by_mem
  cpus=$(nproc 2>/dev/null || echo 2)
  mem_kb=$(awk '/^MemAvailable:/ {print $2}' /proc/meminfo 2>/dev/null || true)
  if [[ -n "$mem_kb" ]]; then
    by_mem=$(( mem_kb / (512 * 1024) ))
    (( by_mem < 1 )) && by_mem=1
    (( by_mem < cpus )) && cpus=$by_mem
  fi
  echo "$cpus"
}
JOBS="${JOBS:-$(default_jobs)}"

MODE="analysis"
INTERFACE=""
INTERNAL_BLOCKS="192.168.0.0/16 172.16.0.0/12 10.0.0.0/8"
IPFIX_PORT=18001
FORCE_BUILD=0
FORCE_CONFIG=0
SKIP_GEOIP=0
START_SERVICES=1
ENABLE_SERVICES=1

usage() {
  cat <<EOF
Usage: sudo $0 [MODE] [OPTIONS]

Build and install SiLK for FlowBAT from source.

Modes:
  --analysis-only          SiLK analysis tools only (default). Use this when
                           flow data lives on another box (FlowBAT SSH mode)
                           or is copied in by other means.
  --sensor                 SiLK + libfixbuf + YAF, a /data repository with
                           the "twoway" site config, and systemd units
                           rwflowpack.service and yaf@<iface>.service.
  --interface IFACE        Interface YAF captures on (required with --sensor).

Options:
  --data-dir DIR           SiLK data repository (default: $DATA_DIR)
  --prefix DIR             Install prefix (default: $PREFIX)
  --internal-blocks "CIDR ..."
                           Internal netblocks for sensors.conf
                           (default: "$INTERNAL_BLOCKS")
  --src-dir DIR            Use tarballs already downloaded into DIR (e.g.
                           fetched with a browser from $RELEASES_URL/)
                           instead of downloading.
  --work-dir DIR           Build directory (default: $WORK_DIR)
  --no-start               Sensor mode: enable units but do not start them.
  --no-enable              Sensor mode: write units but neither enable nor
                           start them.
  --skip-geoip             Do not build country_codes.pmap.
  --force-build            Rebuild even if the requested versions are
                           already installed.
  --force-config           Overwrite existing $DATA_DIR/silk.conf and
                           sensors.conf.
  -j N                     Parallel make jobs (default: $JOBS)
  -h, --help               Show this help.

Environment:
  SILK_VERSION, YAF_VERSION, LIBFIXBUF_VERSION
                           Force a version instead of discovering the newest
                           compatible one from $RELEASES_URL.
                           Pinned fallbacks: SiLK $PINNED_SILK_VERSION, YAF $PINNED_YAF_VERSION,
                           libfixbuf $PINNED_LIBFIXBUF_VERSION.
  SILK_RELEASES_URL        Alternative release directory (mirror).
  MAXMIND_LICENSE_KEY      Build country_codes.pmap from MaxMind GeoLite2
                           Country CSV instead of DB-IP Lite.
  SILK_SRC_DIR, SILK_WORK_DIR, SILK_DATA_DIR, SILK_PREFIX, SILK_LOG_FILE, JOBS

Version constraints: YAF 2.x needs libfixbuf 2.x (>=2.3, <3.0) and SiLK 3.x
accepts libfixbuf 1.7-3.x, so discovery picks the newest libfixbuf 2.x,
YAF 2.x and SiLK 3.x. libfixbuf 3 / YAF 3 must be requested explicitly.
EOF
}

# --------------------------------------------------------------------------
# Helpers
# --------------------------------------------------------------------------
c_info=""; c_ok=""; c_warn=""; c_off=""
if [[ -t 1 ]] && command -v tput >/dev/null 2>&1 && tput setaf 1 >/dev/null 2>&1; then
  c_info=$(tput setaf 6); c_ok=$(tput setaf 2); c_warn=$(tput setaf 3); c_off=$(tput sgr0)
fi
info() { printf '%s==> %s%s\n' "$c_info" "$*" "$c_off"; }
ok()   { printf '%s==> %s%s\n' "$c_ok" "$*" "$c_off"; }
warn() { printf '%sWARNING: %s%s\n' "$c_warn" "$*" "$c_off" >&2; }
die()  { printf 'ERROR: %s\n' "$*" >&2; exit 1; }

trap 'die "failed at line $LINENO: $BASH_COMMAND"' ERR

have_systemd() { [[ -d /run/systemd/system ]] && command -v systemctl >/dev/null 2>&1; }

# Fetch URL to FILE; returns non-zero on HTTP error.
fetch() {
  local url=$1 out=$2
  curl -fsSL --retry 3 --connect-timeout 20 -o "$out" "$url"
}

# A tarball is usable if it is an intact compressed tar whose first entry
# is the expected top directory (a WAF error page served with HTTP 200 is not).
tarball_ok() {
  local file=$1 top=$2
  [[ -s "$file" ]] || return 1
  local first
  first=$(tar tf "$file" 2>/dev/null | head -n1 || true)   # SIGPIPE is fine
  [[ "$first" == "${top}/"* ]]
}

sha256_ok() {
  local file=$1 name=$2
  local want=${PINNED_SHA256[$name]:-}
  [[ -z "$want" ]] && return 0
  local got
  got=$(sha256sum "$file" | awk '{print $1}')
  if [[ "$got" != "$want" ]]; then
    warn "$name: SHA-256 mismatch (got $got, want $want)"
    return 1
  fi
}

# Obtain tarball NAME (e.g. silk-3.24.2.tar.gz) into WORK_DIR.
obtain() {
  local name=$1 top=${1%.tar.*}
  local dest="$WORK_DIR/$name"
  if tarball_ok "$dest" "$top" && sha256_ok "$dest" "$name"; then
    info "Using cached $dest"; return 0
  fi
  if [[ -n "$SRC_DIR" && -f "$SRC_DIR/$name" ]]; then
    cp -f "$SRC_DIR/$name" "$dest"
    if tarball_ok "$dest" "$top" && sha256_ok "$dest" "$name"; then
      info "Using $SRC_DIR/$name"; return 0
    fi
    warn "$SRC_DIR/$name is not a valid $top tarball"
  fi
  info "Downloading $RELEASES_URL/$name"
  if fetch "$RELEASES_URL/$name" "$dest.part" && tarball_ok "$dest.part" "$top" \
       && sha256_ok "$dest.part" "$name"; then
    mv -f "$dest.part" "$dest"; return 0
  fi
  rm -f "$dest.part"
  die "could not obtain $name: $RELEASES_URL refused the download or returned something that is not a valid tarball (CERT's web firewall rejects some scripted clients). Download $name with a web browser from $RELEASES_URL/ into a directory and re-run with --src-dir DIR."
}

# Newest version of PKG with the given major from the release index (or empty).
discover() {
  local pkg=$1 major=$2
  [[ -s "$WORK_DIR/releases.html" ]] || return 0
  grep -oE "${pkg}-${major}\.[0-9]+\.[0-9]+\.tar\.gz" "$WORK_DIR/releases.html" \
    | sed -E "s/^${pkg}-//; s/\.tar\.gz$//" | sort -uV | tail -n1 || true
}

installed_silk_version() {
  [[ -x "$PREFIX/bin/rwfilter" ]] || return 0
  "$PREFIX/bin/rwfilter" --version 2>/dev/null | sed -nE '1s/.*SiLK ([0-9][0-9.]*[0-9]).*/\1/p'
}
installed_yaf_version() {
  [[ -x "$PREFIX/bin/yaf" ]] || return 0
  "$PREFIX/bin/yaf" --version 2>&1 | grep -oE '[0-9]+\.[0-9]+\.[0-9]+' | head -n1 || true
}
installed_fixbuf_version() {
  PKG_CONFIG_PATH="$PREFIX/lib/pkgconfig" pkg-config --modversion libfixbuf 2>/dev/null || true
}

build_autotools() {
  # build_autotools <srcdir> <configure args...>
  local dir=$1; shift
  ( cd "$dir"
    ./configure --prefix="$PREFIX" "$@"
    make -j"$JOBS"
    make install )
  ldconfig
}

# --------------------------------------------------------------------------
# Argument parsing
# --------------------------------------------------------------------------
while (($#)); do
  case "$1" in
    --analysis-only) MODE="analysis" ;;
    --sensor) MODE="sensor" ;;
    --interface) INTERFACE=${2:?--interface needs a value}; shift ;;
    --interface=*) INTERFACE=${1#*=} ;;
    --data-dir) DATA_DIR=${2:?}; shift ;;
    --prefix) PREFIX=${2:?}; shift ;;
    --internal-blocks) INTERNAL_BLOCKS=${2:?}; shift ;;
    --src-dir) SRC_DIR=${2:?}; shift ;;
    --work-dir) WORK_DIR=${2:?}; shift ;;
    --no-start) START_SERVICES=0 ;;
    --no-enable) ENABLE_SERVICES=0; START_SERVICES=0 ;;
    --skip-geoip) SKIP_GEOIP=1 ;;
    --force-build) FORCE_BUILD=1 ;;
    --force-config) FORCE_CONFIG=1 ;;
    -j) JOBS=${2:?}; shift ;;
    -j*) JOBS=${1#-j} ;;
    -h|--help) usage; exit 0 ;;
    *) usage >&2; die "unknown argument: $1" ;;
  esac
  shift
done

[[ $EUID -eq 0 ]] || die "run as root (sudo $0 ...)"
if [[ "$MODE" == "sensor" ]]; then
  [[ -n "$INTERFACE" ]] || die "--sensor requires --interface IFACE (one of: $(cd /sys/class/net && printf '%s ' *))"
  [[ -d "/sys/class/net/$INTERFACE" ]] || die "interface '$INTERFACE' does not exist"
fi

mkdir -p "$WORK_DIR" "$(dirname "$LOG_FILE")"
exec > >(tee -a "$LOG_FILE") 2>&1
info "silk-build.sh starting $(date -Is): mode=$MODE interface=${INTERFACE:-n/a} prefix=$PREFIX data=$DATA_DIR"

# --------------------------------------------------------------------------
# Build dependencies
# --------------------------------------------------------------------------
export DEBIAN_FRONTEND=noninteractive
info "Installing build dependencies"
apt-get update -qq
apt-get install -y -qq --no-install-recommends \
  build-essential pkg-config ca-certificates curl \
  libglib2.0-dev libpcap-dev zlib1g-dev liblzo2-dev libssl-dev \
  python3 python3-dev unzip >/dev/null

# --------------------------------------------------------------------------
# Versions
# --------------------------------------------------------------------------
info "Discovering current releases from $RELEASES_URL/"
rm -f "$WORK_DIR/releases.html"
fetch "$RELEASES_URL/" "$WORK_DIR/releases.html" 2>/dev/null || rm -f "$WORK_DIR/releases.html"

LIBFIXBUF_VERSION="${LIBFIXBUF_VERSION:-$(discover libfixbuf 2)}"
YAF_VERSION="${YAF_VERSION:-$(discover yaf 2)}"
SILK_VERSION="${SILK_VERSION:-$(discover silk 3)}"
if [[ -z "$SILK_VERSION" || -z "$YAF_VERSION" || -z "$LIBFIXBUF_VERSION" ]]; then
  warn "release discovery failed or incomplete; using pinned versions where needed"
fi
LIBFIXBUF_VERSION=${LIBFIXBUF_VERSION:-$PINNED_LIBFIXBUF_VERSION}
YAF_VERSION=${YAF_VERSION:-$PINNED_YAF_VERSION}
SILK_VERSION=${SILK_VERSION:-$PINNED_SILK_VERSION}
info "Versions: libfixbuf $LIBFIXBUF_VERSION, YAF $YAF_VERSION, SiLK $SILK_VERSION"

export PKG_CONFIG_PATH="$PREFIX/lib/pkgconfig${PKG_CONFIG_PATH:+:$PKG_CONFIG_PATH}"

# --------------------------------------------------------------------------
# libfixbuf (always: SiLK uses it for IPFIX support in both modes)
# --------------------------------------------------------------------------
if (( FORCE_BUILD )) || [[ "$(installed_fixbuf_version)" != "$LIBFIXBUF_VERSION" ]]; then
  obtain "libfixbuf-$LIBFIXBUF_VERSION.tar.gz"
  rm -rf "$WORK_DIR/libfixbuf-$LIBFIXBUF_VERSION"
  tar xzf "$WORK_DIR/libfixbuf-$LIBFIXBUF_VERSION.tar.gz" -C "$WORK_DIR"
  info "Building libfixbuf $LIBFIXBUF_VERSION"
  build_autotools "$WORK_DIR/libfixbuf-$LIBFIXBUF_VERSION"
else
  ok "libfixbuf $LIBFIXBUF_VERSION already installed"
fi

# --------------------------------------------------------------------------
# YAF (sensor mode)
# --------------------------------------------------------------------------
ensure_pcre() {
  # YAF's application labeler (--applabel) needs PCRE. YAF >= 2.18-ish uses
  # PCRE2 (libpcre2-8), which Ubuntu packages. Older YAF 2.x needs PCRE1,
  # which Ubuntu 26.04 no longer ships; use a newer YAF in that case.
  local yafsrc=$1
  if grep -q 'libpcre2' "$yafsrc/configure.ac" 2>/dev/null; then
    apt-get install -y -qq libpcre2-dev >/dev/null
  elif apt-cache policy libpcre3-dev 2>/dev/null | grep -q 'Candidate: [0-9]'; then
    apt-get install -y -qq libpcre3-dev >/dev/null
  else
    die "YAF $YAF_VERSION needs PCRE1 (libpcre3-dev), which this Ubuntu release does not package; use YAF >= $PINNED_YAF_VERSION"
  fi
}

if [[ "$MODE" == "sensor" ]]; then
  if (( FORCE_BUILD )) || [[ "$(installed_yaf_version)" != "$YAF_VERSION" ]]; then
    obtain "yaf-$YAF_VERSION.tar.gz"
    rm -rf "$WORK_DIR/yaf-$YAF_VERSION"
    tar xzf "$WORK_DIR/yaf-$YAF_VERSION.tar.gz" -C "$WORK_DIR"
    ensure_pcre "$WORK_DIR/yaf-$YAF_VERSION"
    info "Building YAF $YAF_VERSION"
    build_autotools "$WORK_DIR/yaf-$YAF_VERSION" --enable-applabel
  else
    ok "YAF $YAF_VERSION already installed"
  fi
fi

# --------------------------------------------------------------------------
# SiLK
# --------------------------------------------------------------------------
if (( FORCE_BUILD )) || [[ "$(installed_silk_version)" != "$SILK_VERSION" ]]; then
  obtain "silk-$SILK_VERSION.tar.gz"
  rm -rf "$WORK_DIR/silk-$SILK_VERSION"
  tar xzf "$WORK_DIR/silk-$SILK_VERSION.tar.gz" -C "$WORK_DIR"
  info "Building SiLK $SILK_VERSION"
  build_autotools "$WORK_DIR/silk-$SILK_VERSION" \
    --with-libfixbuf="$PREFIX/lib/pkgconfig" --with-python=python3 --enable-ipv6 \
    --enable-data-rootdir="$DATA_DIR"
else
  ok "SiLK $SILK_VERSION already installed"
fi

# Shared library search path (idempotent).
info "Writing /etc/ld.so.conf.d/silk.conf"
printf '%s\n' "$PREFIX/lib" "$PREFIX/lib/silk" > /etc/ld.so.conf.d/silk.conf
ldconfig

# --------------------------------------------------------------------------
# Data repository: twoway site config + sensors.conf (both modes, as the
# old scripts did; FlowBAT's local mode reads /data/silk.conf).
# --------------------------------------------------------------------------
mkdir -p "$DATA_DIR"
site_conf="$WORK_DIR/silk-$SILK_VERSION/site/twoway/silk.conf"
[[ -f "$site_conf" ]] || site_conf="$PREFIX/share/silk/twoway-silk.conf"
if [[ ! -f "$DATA_DIR/silk.conf" ]] || (( FORCE_CONFIG )); then
  if [[ ! -f "$site_conf" ]]; then
    obtain "silk-$SILK_VERSION.tar.gz"
    tar xzf "$WORK_DIR/silk-$SILK_VERSION.tar.gz" -C "$WORK_DIR" "silk-$SILK_VERSION/site/twoway/silk.conf"
    site_conf="$WORK_DIR/silk-$SILK_VERSION/site/twoway/silk.conf"
  fi
  install -m 0644 "$site_conf" "$DATA_DIR/silk.conf"
  ok "Installed $DATA_DIR/silk.conf (twoway)"
else
  ok "Keeping existing $DATA_DIR/silk.conf"
fi

if [[ ! -f "$DATA_DIR/sensors.conf" ]] || (( FORCE_CONFIG )); then
  {
    echo "probe S0 ipfix"
    echo "    listen-on-port $IPFIX_PORT"
    echo "    protocol tcp"
    echo "    listen-as-host 127.0.0.1"
    echo "end probe"
    echo ""
    echo "group my-network"
    for b in $INTERNAL_BLOCKS; do echo "    ipblocks $b    # internal; adjust to your network"; done
    echo "end group"
    echo ""
    echo "sensor S0"
    echo "    ipfix-probes S0"
    echo "    internal-ipblocks @my-network"
    echo "    external-ipblocks remainder"
    echo "end sensor"
  } > "$DATA_DIR/sensors.conf"
  ok "Wrote $DATA_DIR/sensors.conf (sensor S0)"
else
  ok "Keeping existing $DATA_DIR/sensors.conf"
fi

# --------------------------------------------------------------------------
# GeoIP country code prefix map
# --------------------------------------------------------------------------
build_geoip() {
  local gdir="$WORK_DIR/geoip" out="$PREFIX/share/silk/country_codes.pmap"
  rm -rf "$gdir"; mkdir -p "$gdir/csv"
  if [[ -n "${MAXMIND_LICENSE_KEY:-}" ]]; then
    info "Building country_codes.pmap from MaxMind GeoLite2 Country CSV"
    fetch "https://download.maxmind.com/app/geoip_download?edition_id=GeoLite2-Country-CSV&license_key=${MAXMIND_LICENSE_KEY}&suffix=zip" \
      "$gdir/geolite2.zip" || { warn "MaxMind download failed"; return 1; }
    unzip -q -j -o "$gdir/geolite2.zip" '*/GeoLite2-Country-*.csv' -d "$gdir/csv"
  else
    info "Building country_codes.pmap from DB-IP Lite country CSV (CC BY 4.0, https://db-ip.com)"
    local month got=""
    for month in "$(date +%Y-%m)" "$(date -d '-1 month' +%Y-%m)"; do
      if fetch "https://download.db-ip.com/free/dbip-country-lite-${month}.csv.gz" "$gdir/dbip.csv.gz"; then
        got=1; break
      fi
    done
    [[ -n "$got" ]] || { warn "DB-IP download failed"; return 1; }
    # rwgeoip2ccmap reads GeoIP2/GeoLite2 CSV (a directory of Blocks-IPv4,
    # Blocks-IPv6 and Locations-en files) or the legacy GeoIP CSV; it does
    # not read DB-IP's "start,end,CC" ranges. Convert to GeoLite2 layout.
    gzip -dc "$gdir/dbip.csv.gz" | python3 -I -c '
import csv, ipaddress, sys
out = sys.argv[1]
ids = {}
v4 = open(out + "/GeoLite2-Country-Blocks-IPv4.csv", "w", newline="")
v6 = open(out + "/GeoLite2-Country-Blocks-IPv6.csv", "w", newline="")
hdr = "network,geoname_id,registered_country_geoname_id,represented_country_geoname_id,is_anonymous_proxy,is_satellite_provider\n"
v4.write(hdr); v6.write(hdr)
for row in csv.reader(sys.stdin):
    if len(row) < 3:
        continue
    start, end, cc = row[0], row[1], row[2].strip().upper()
    if len(cc) != 2 or cc == "ZZ":
        continue
    gid = ids.setdefault(cc, len(ids) + 1)
    a, b = ipaddress.ip_address(start), ipaddress.ip_address(end)
    f = v4 if a.version == 4 else v6
    for net in ipaddress.summarize_address_range(a, b):
        f.write(f"{net},{gid},{gid},,0,0\n")
v4.close(); v6.close()
with open(out + "/GeoLite2-Country-Locations-en.csv", "w", newline="") as loc:
    loc.write("geoname_id,locale_code,continent_code,continent_name,country_iso_code,country_name,is_in_european_union\n")
    for cc, gid in sorted(ids.items(), key=lambda kv: kv[1]):
        loc.write(f"{gid},en,,,{cc},{cc},0\n")
' "$gdir/csv"
  fi
  "$PREFIX/bin/rwgeoip2ccmap" --input-path="$gdir/csv" --output-path="$gdir/country_codes.pmap"
  install -m 0644 "$gdir/country_codes.pmap" "$out"
  ok "Installed $out"
}
if (( SKIP_GEOIP )); then
  info "Skipping GeoIP prefix map (--skip-geoip)"
elif [[ -s "$PREFIX/share/silk/country_codes.pmap" ]] && (( ! FORCE_BUILD )); then
  ok "Keeping existing $PREFIX/share/silk/country_codes.pmap (use --force-build to refresh)"
else
  build_geoip || warn "country_codes.pmap was not built; country-code fields will be unavailable"
fi

# --------------------------------------------------------------------------
# Sensor mode: systemd services (replaces the old /etc/rc.local lines)
# --------------------------------------------------------------------------
if [[ "$MODE" == "sensor" ]]; then
  info "Writing systemd units rwflowpack.service and yaf@.service"
  cat > /etc/systemd/system/rwflowpack.service <<EOF
# Installed by FlowBAT support/silk-build.sh
[Unit]
Description=SiLK rwflowpack (packs YAF IPFIX into $DATA_DIR)
Documentation=man:rwflowpack(8)
After=network.target

[Service]
Type=simple
ExecStart=$PREFIX/sbin/rwflowpack --compression-method=best \\
    --sensor-configuration=$DATA_DIR/sensors.conf \\
    --site-config-file=$DATA_DIR/silk.conf \\
    --output-mode=local-storage --root-directory=$DATA_DIR/ \\
    --pidfile=/run/rwflowpack.pid --log-level=info \\
    --log-destination=stderr --no-daemon
Restart=on-failure
RestartSec=5

[Install]
WantedBy=multi-user.target
EOF
  cat > /etc/systemd/system/yaf@.service <<EOF
# Installed by FlowBAT support/silk-build.sh
# Instance name is the capture interface: systemctl enable --now yaf@eth0
[Unit]
Description=YAF flow meter on %i (IPFIX to rwflowpack)
Documentation=man:yaf(1)
Wants=rwflowpack.service
Wants=network-online.target
After=rwflowpack.service network-online.target

[Service]
Type=simple
ExecStart=$PREFIX/bin/yaf --silk --ipfix=tcp --live=pcap \\
    --out=127.0.0.1 --ipfix-port=$IPFIX_PORT --in=%i \\
    --applabel --max-payload=384
Restart=on-failure
RestartSec=5
# yaf only notices SIGTERM when a packet or pcap timeout arrives, so an idle
# interface can stall shutdown; do not wait the default 90 s.
TimeoutStopSec=15

[Install]
WantedBy=multi-user.target
EOF
  if have_systemd; then
    systemctl daemon-reload
    if (( ENABLE_SERVICES )); then
      if (( START_SERVICES )); then
        systemctl enable --now rwflowpack.service "yaf@${INTERFACE}.service"
        systemctl restart rwflowpack.service "yaf@${INTERFACE}.service"
      else
        systemctl enable rwflowpack.service "yaf@${INTERFACE}.service"
      fi
    fi
    ok "Services: $(systemctl is-active rwflowpack.service || true) rwflowpack, $(systemctl is-active "yaf@${INTERFACE}.service" || true) yaf@${INTERFACE}"
  else
    warn "systemd is not running here; units were written but not enabled or started"
  fi
fi

# --------------------------------------------------------------------------
# Summary
# --------------------------------------------------------------------------
ok "Done."
echo "  SiLK:      $("$PREFIX/bin/rwfilter" --version | head -n1 || true)"
[[ "$MODE" == "sensor" ]] && echo "  YAF:       $("$PREFIX/bin/yaf" --version 2>&1 | head -n1 || true)"
echo "  libfixbuf: $(installed_fixbuf_version)"
echo "  Data:      $DATA_DIR (silk.conf, sensors.conf)"
echo "  Log:       $LOG_FILE"
