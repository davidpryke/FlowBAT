#!/usr/bin/env bash
# flowbat_https.sh: put FlowBAT behind an nginx HTTPS reverse proxy.
#
#  * TLS 1.2 / 1.3 only (Mozilla "intermediate" ciphers), HSTS
#  * WebSocket upgrade headers (needed by Meteor DDP and by the
#    Fastify /api/live socket)
#  * self-signed certificate by default, or Let's Encrypt via
#    certbot's nginx plugin with --certbot DOMAIN
#  * proxies to FlowBAT on 127.0.0.1:1800; FlowBAT itself should listen on
#    127.0.0.1 only once this proxy is in place.
#
# Non-interactive and idempotent. Run with --help for usage.

set -Eeuo pipefail

UPSTREAM="127.0.0.1:1800"
SERVER_NAME=""
CERTBOT_DOMAIN=""
CERTBOT_EMAIL=""
REGEN_CERT=0
KEEP_DEFAULT_SITE=0
SITE=flowbat
SSL_DIR=/etc/nginx/ssl
SITE_FILE=/etc/nginx/sites-available/$SITE

usage() {
  cat <<EOF
Usage: sudo $0 [OPTIONS]

Install nginx as an HTTPS reverse proxy for FlowBAT.

Options:
  --server-name NAME     Host name for the certificate and server_name
                         (default: \$(hostname -f)).
  --upstream HOST:PORT   FlowBAT address (default: $UPSTREAM).
  --certbot DOMAIN       Get a Let's Encrypt certificate for DOMAIN with
                         certbot (DOMAIN must resolve to this host and port
                         80 must be reachable). Implies --server-name DOMAIN.
  --email ADDRESS        Contact e-mail for Let's Encrypt (recommended with
                         --certbot; without it certbot registers anonymously).
  --regenerate-cert      Replace an existing self-signed certificate.
  --keep-default-site    Do not disable nginx's stock 'default' site.
  -h, --help             Show this help.

Files: $SITE_FILE, $SSL_DIR/flowbat.{crt,key}
EOF
}

info() { printf '==> %s\n' "$*"; }
warn() { printf 'WARNING: %s\n' "$*" >&2; }
die()  { printf 'ERROR: %s\n' "$*" >&2; exit 1; }
trap 'die "failed at line $LINENO: $BASH_COMMAND"' ERR

while (($#)); do
  case "$1" in
    --server-name) SERVER_NAME=${2:?}; shift ;;
    --upstream) UPSTREAM=${2:?}; shift ;;
    --certbot) CERTBOT_DOMAIN=${2:?--certbot needs a domain}; shift ;;
    --email) CERTBOT_EMAIL=${2:?}; shift ;;
    --regenerate-cert) REGEN_CERT=1 ;;
    --keep-default-site) KEEP_DEFAULT_SITE=1 ;;
    -h|--help) usage; exit 0 ;;
    *) usage >&2; die "unknown argument: $1" ;;
  esac
  shift
done

[[ $EUID -eq 0 ]] || die "run as root (sudo $0 ...)"
[[ -n "$CERTBOT_DOMAIN" ]] && SERVER_NAME=$CERTBOT_DOMAIN
[[ -n "$SERVER_NAME" ]] || SERVER_NAME=$(hostname -f 2>/dev/null || hostname)
[[ "$SERVER_NAME" =~ ^[A-Za-z0-9.-]+$ ]] || die "invalid server name: $SERVER_NAME"
upstream_re='^[][A-Za-z0-9.:-]+:[0-9]+$'
[[ "$UPSTREAM" =~ $upstream_re ]] || die "invalid upstream: $UPSTREAM"

have_systemd() { [[ -d /run/systemd/system ]] && command -v systemctl >/dev/null 2>&1; }

reload_nginx() {
  nginx -t
  if have_systemd; then
    systemctl enable nginx >/dev/null 2>&1 || true
    systemctl reload-or-restart nginx
  elif pgrep -x nginx >/dev/null; then
    nginx -s reload
  else
    nginx
  fi
}

export DEBIAN_FRONTEND=noninteractive
pkgs=(nginx openssl)
[[ -n "$CERTBOT_DOMAIN" ]] && pkgs+=(certbot python3-certbot-nginx)
missing=()
for p in "${pkgs[@]}"; do dpkg -s "$p" >/dev/null 2>&1 || missing+=("$p"); done
if ((${#missing[@]})); then
  info "Installing ${missing[*]}"
  apt-get update -qq
  apt-get install -y -qq "${missing[@]}" >/dev/null
fi

# --------------------------------------------------------------------------
# Self-signed certificate (also used as a bootstrap before certbot runs)
# --------------------------------------------------------------------------
install -d -m 0700 "$SSL_DIR"
if [[ ! -s "$SSL_DIR/flowbat.crt" || ! -s "$SSL_DIR/flowbat.key" ]] || (( REGEN_CERT )); then
  san="DNS:$SERVER_NAME,DNS:localhost,IP:127.0.0.1"
  for ip in $(hostname -I 2>/dev/null || true); do san+=",IP:$ip"; done
  info "Generating self-signed certificate for $SERVER_NAME ($san)"
  openssl req -x509 -newkey rsa:3072 -sha256 -nodes -days 825 \
    -subj "/CN=$SERVER_NAME" -addext "subjectAltName=$san" \
    -keyout "$SSL_DIR/flowbat.key" -out "$SSL_DIR/flowbat.crt" 2>/dev/null
  chmod 0600 "$SSL_DIR/flowbat.key"
else
  info "Keeping existing certificate $SSL_DIR/flowbat.crt"
fi

# --------------------------------------------------------------------------
# nginx site
# --------------------------------------------------------------------------
write_site() {
  local cert=$1 key=$2 listen_tls http2_line="" ver
  ver=$(nginx -v 2>&1 | sed -nE 's|.*nginx/([0-9.]+).*|\1|p')
  # "http2 on;" exists since nginx 1.25.1; older versions use the listen flag.
  if [[ "$(printf '%s\n1.25.1\n' "$ver" | sort -V | head -n1)" == "1.25.1" ]]; then
    listen_tls="ssl"; http2_line="    http2 on;"
  else
    listen_tls="ssl http2"
  fi
  cat > "$SITE_FILE" <<EOF
# FlowBAT HTTPS reverse proxy, written by support/flowbat_https.sh.
# Re-running the script regenerates this file.

map \$http_upgrade \$flowbat_connection_upgrade {
    default upgrade;
    ''      '';      # keep upstream keepalive for plain requests
}

upstream flowbat_app {
    server $UPSTREAM;
    keepalive 16;
}

server {
    listen 80 default_server;
    listen [::]:80 default_server;
    server_name $SERVER_NAME;
    server_tokens off;

    location /.well-known/acme-challenge/ { root /var/www/html; }

    location / { return 301 https://\$host\$request_uri; }
}

server {
    listen 443 $listen_tls default_server;
    listen [::]:443 $listen_tls default_server;
$http2_line
    server_name $SERVER_NAME;
    server_tokens off;

    ssl_certificate     $cert;
    ssl_certificate_key $key;
    ssl_protocols TLSv1.2 TLSv1.3;
    ssl_ciphers ECDHE-ECDSA-AES128-GCM-SHA256:ECDHE-RSA-AES128-GCM-SHA256:ECDHE-ECDSA-AES256-GCM-SHA384:ECDHE-RSA-AES256-GCM-SHA384:ECDHE-ECDSA-CHACHA20-POLY1305:ECDHE-RSA-CHACHA20-POLY1305:DHE-RSA-AES128-GCM-SHA256:DHE-RSA-AES256-GCM-SHA384;
    ssl_prefer_server_ciphers off;
    ssl_session_cache shared:FlowBAT_SSL:10m;
    ssl_session_timeout 1d;
    ssl_session_tickets off;

    add_header Strict-Transport-Security "max-age=31536000" always;
    add_header X-Content-Type-Options nosniff always;
    add_header X-Frame-Options SAMEORIGIN always;

    # Uploaded IP sets / tuple files can be large.
    client_max_body_size 64m;

    location / {
        proxy_pass http://flowbat_app;
        proxy_http_version 1.1;
        proxy_set_header Upgrade \$http_upgrade;
        proxy_set_header Connection \$flowbat_connection_upgrade;
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
        proxy_set_header X-Forwarded-Host \$host;
        # Long-running SiLK queries and idle live-update sockets.
        proxy_read_timeout 1h;
        proxy_send_timeout 1h;
        proxy_buffering off;
    }
}
EOF
}

write_site "$SSL_DIR/flowbat.crt" "$SSL_DIR/flowbat.key"
ln -sfn "$SITE_FILE" /etc/nginx/sites-enabled/$SITE
if (( ! KEEP_DEFAULT_SITE )) && [[ -e /etc/nginx/sites-enabled/default ]]; then
  info "Disabling nginx's default site (it also claims port 80 default_server)"
  rm -f /etc/nginx/sites-enabled/default
fi
reload_nginx

# --------------------------------------------------------------------------
# Optional Let's Encrypt certificate
# --------------------------------------------------------------------------
if [[ -n "$CERTBOT_DOMAIN" ]]; then
  info "Requesting a Let's Encrypt certificate for $CERTBOT_DOMAIN"
  cb=(certbot certonly --nginx --non-interactive --agree-tos --keep-until-expiring -d "$CERTBOT_DOMAIN")
  if [[ -n "$CERTBOT_EMAIL" ]]; then cb+=(-m "$CERTBOT_EMAIL"); else cb+=(--register-unsafely-without-email); fi
  "${cb[@]}"
  le="/etc/letsencrypt/live/$CERTBOT_DOMAIN"
  write_site "$le/fullchain.pem" "$le/privkey.pem"
  # certbot.timer renews; reload nginx afterwards so it serves the new cert.
  install -d /etc/letsencrypt/renewal-hooks/deploy
  printf '#!/bin/sh\nsystemctl reload nginx\n' > /etc/letsencrypt/renewal-hooks/deploy/flowbat-nginx-reload
  chmod 0755 /etc/letsencrypt/renewal-hooks/deploy/flowbat-nginx-reload
  reload_nginx
fi

# --------------------------------------------------------------------------
# Advice
# --------------------------------------------------------------------------
port=${UPSTREAM##*:}
if command -v ss >/dev/null 2>&1 && ss -Hltn "sport = :$port" 2>/dev/null | awk '{print $4}' | grep -qE '^(\*|0\.0\.0\.0|\[::\]):'; then
  warn "FlowBAT is listening on all interfaces on port $port; bind it to 127.0.0.1 so it is only reachable through HTTPS."
fi
info "Done. Browse to https://$SERVER_NAME/"
if [[ -z "$CERTBOT_DOMAIN" ]]; then
  info "The certificate is self-signed; browsers will warn until you trust $SSL_DIR/flowbat.crt or use --certbot."
fi
exit 0
