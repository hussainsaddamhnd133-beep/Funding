#!/usr/bin/env bash
#
# Avenore Fund — one-shot installer for a fresh Ubuntu/Debian VPS.
#
#   sudo bash deploy/install.sh fund.example.com
#
# Installs Node 22, nginx and a systemd service, generates ADMIN_TOKEN,
# enables HTTPS with a free certificate, and prints the admin sign-in details.
# Safe to re-run: it updates the code and restarts the service.
#
set -euo pipefail

DOMAIN="${1:-}"
REPO="${AVENORE_REPO:-https://github.com/hussainsaddamhnd133-beep/Funding.git}"
BRANCH="${AVENORE_BRANCH:-arena/104da575-funding}"
APP_DIR=/var/www/avenore
SERVICE=avenore
APP_USER=www-data

say() { printf '\n\033[1;33m==> %s\033[0m\n' "$*"; }
die() { printf '\n\033[1;31mERROR: %s\033[0m\n' "$*" >&2; exit 1; }

[ "$(id -u)" -eq 0 ] || die "Run this with sudo: sudo bash deploy/install.sh <domain>"
[ -n "$DOMAIN" ] || die "Usage: sudo bash deploy/install.sh <domain>   e.g. fund.example.com"

say "1/8  Installing system packages"
export DEBIAN_FRONTEND=noninteractive
apt-get update -qq
apt-get install -y -qq curl git nginx ca-certificates >/dev/null

say "2/8  Installing Node.js 22"
if ! command -v node >/dev/null || [ "$(node -v | cut -d. -f1 | tr -d v)" -lt 20 ]; then
  curl -fsSL https://deb.nodesource.com/setup_22.x | bash - >/dev/null
  apt-get install -y -qq nodejs >/dev/null
fi
echo "    node $(node -v), npm $(npm -v)"

say "3/8  Fetching the code into $APP_DIR"
if [ -d "$APP_DIR/.git" ]; then
  git -C "$APP_DIR" fetch --quiet origin "$BRANCH"
  git -C "$APP_DIR" checkout --quiet "$BRANCH"
  git -C "$APP_DIR" reset --hard --quiet "origin/$BRANCH"
else
  git clone --quiet --branch "$BRANCH" "$REPO" "$APP_DIR"
fi
mkdir -p "$APP_DIR/data"
chown -R "$APP_USER:$APP_USER" "$APP_DIR"

say "4/8  Generating secrets"
ENV_FILE=/etc/avenore.env
if [ ! -f "$ENV_FILE" ]; then
  ADMIN_TOKEN=$(openssl rand -hex 32)
  IP_SALT=$(openssl rand -hex 16)
  cat > "$ENV_FILE" <<ENVEOF
NODE_ENV=production
PORT=3000
HOST=127.0.0.1
DATA_DIR=$APP_DIR/data
ADMIN_TOKEN=$ADMIN_TOKEN
IP_SALT=$IP_SALT
ENVEOF
  chmod 600 "$ENV_FILE"
  echo "    wrote $ENV_FILE (mode 600)"
else
  echo "    $ENV_FILE already exists — keeping the existing token"
fi
ADMIN_TOKEN=$(grep '^ADMIN_TOKEN=' "$ENV_FILE" | cut -d= -f2-)

say "5/8  Creating the systemd service"
cat > "/etc/systemd/system/$SERVICE.service" <<UNITEOF
[Unit]
Description=Avenore Fund
Documentation=https://${DOMAIN}
After=network.target

[Service]
Type=simple
User=$APP_USER
WorkingDirectory=$APP_DIR
EnvironmentFile=-$ENV_FILE
ExecStart=$(command -v node) $APP_DIR/server.js
Restart=always
RestartSec=3
NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=full
ReadWritePaths=$APP_DIR/data

[Install]
WantedBy=multi-user.target
UNITEOF
systemctl daemon-reload
systemctl enable --quiet "$SERVICE"
systemctl restart "$SERVICE"
sleep 2
systemctl is-active --quiet "$SERVICE" || { journalctl -u "$SERVICE" -n 30 --no-pager; die "Service did not start"; }
echo "    $SERVICE is running"

say "6/8  Configuring nginx for $DOMAIN"
cat > "/etc/nginx/sites-available/$SERVICE" <<NGINXEOF
server {
    listen 80;
    listen [::]:80;
    server_name $DOMAIN;

    client_max_body_size 1m;

    # Let the app see the real client IP for rate limiting.
    proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto \$scheme;
    proxy_set_header Host \$host;

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade \$http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_read_timeout 30s;
    }
}
NGINXEOF
ln -sf "/etc/nginx/sites-available/$SERVICE" "/etc/nginx/sites-enabled/$SERVICE"
rm -f /etc/nginx/sites-enabled/default
nginx -t
systemctl reload nginx
echo "    nginx is proxying $DOMAIN -> 127.0.0.1:3000"

say "7/8  Firewall"
if command -v ufw >/dev/null; then
  ufw allow OpenSSH >/dev/null 2>&1 || true
  ufw allow 'Nginx Full' >/dev/null 2>&1 || true
  echo "    ufw rules set (run 'ufw enable' if it is still inactive)"
else
  echo "    ufw not installed — make sure ports 22, 80 and 443 are open in the Hostinger panel"
fi

say "8/8  HTTPS certificate"
if command -v certbot >/dev/null; then
  certbot --nginx -d "$DOMAIN" --non-interactive --agree-tos --register-unsafely-without-email --redirect || \
    echo "    certbot could not issue a certificate yet. Point the domain's DNS at this server first, then run:
       sudo certbot --nginx -d $DOMAIN"
else
  apt-get install -y -qq certbot python3-certbot-nginx >/dev/null
  certbot --nginx -d "$DOMAIN" --non-interactive --agree-tos --register-unsafely-without-email --redirect || \
    echo "    certbot could not issue a certificate yet. Point the domain's DNS at this server first, then run:
       sudo certbot --nginx -d $DOMAIN"
fi

HTTPS="http"
[ -d "/etc/letsencrypt/live/$DOMAIN" ] && HTTPS="https"

cat <<DONE

────────────────────────────────────────────────────────
  Avenore Fund is installed.

  Site          ${HTTPS}://${DOMAIN}
  Track page    ${HTTPS}://${DOMAIN}/track
  Admin panel   ${HTTPS}://${DOMAIN}/admin
  Health check  ${HTTPS}://${DOMAIN}/api/health

  ADMIN TOKEN (paste this into /admin):

      ${ADMIN_TOKEN}

  Saved in ${ENV_FILE} — keep that file private.

  Useful commands
    sudo systemctl status $SERVICE      service state
    sudo journalctl -u $SERVICE -f      live logs
    sudo systemctl restart $SERVICE     restart

  Backups (run daily from cron)
    cd $APP_DIR && sudo -u $APP_USER node scripts/backup.js backup

  Update to the latest code
    sudo bash $APP_DIR/deploy/install.sh ${DOMAIN}

────────────────────────────────────────────────────────
DONE
