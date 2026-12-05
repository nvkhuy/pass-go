# Deploying Pass Go to a Fresh Ubuntu 24.04 VPS

This guide takes a fresh Ubuntu 24.04 LTS VPS (minimum 1 vCPU / 1 GB RAM; 2 GB RAM recommended) to a live HTTPS deployment of Pass Go behind Caddy.

## 1. Point DNS at the VPS

Create an `A` record (and `AAAA` record if your VPS has IPv6) pointing your chosen domain (for example, `play.example.com`) to the VPS IP address.

## 2. Initial Server Hardening

SSH into the VPS as `root`:

```bash
apt update && apt upgrade -y
apt install -y ufw unattended-upgrades curl ca-certificates gnupg
dpkg-reconfigure -plow unattended-upgrades
```

Create a non-root `deploy` user and copy your SSH public key:

```bash
adduser --disabled-password --gecos "" deploy
usermod -aG sudo deploy
mkdir -p /home/deploy/.ssh
cp /root/.ssh/authorized_keys /home/deploy/.ssh/
chown -R deploy:deploy /home/deploy/.ssh
chmod 700 /home/deploy/.ssh && chmod 600 /home/deploy/.ssh/authorized_keys
```

Disable SSH password login (`/etc/ssh/sshd_config.d/99-hardening.conf`):

```bash
cat <<'EOF' > /etc/ssh/sshd_config.d/99-hardening.conf
PasswordAuthentication no
PermitRootLogin no
EOF
systemctl reload ssh
```

Enable the firewall:

```bash
ufw allow 22/tcp
ufw allow 80/tcp
ufw allow 443/tcp
ufw allow 443/udp
ufw --force enable
```

## 3. Install Docker Engine & Compose Plugin

```bash
install -m 0755 -d /etc/apt/keyrings
curl -fsSL https://download.docker.com/linux/ubuntu/gpg | gpg --dearmor -o /etc/apt/keyrings/docker.gpg
chmod a+r /etc/apt/keyrings/docker.gpg
echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.gpg] \
  https://download.docker.com/linux/ubuntu $(. /etc/os-release && echo "$VERSION_CODENAME") stable" \
  > /etc/apt/sources.list.d/docker.list
apt update && apt install -y docker-ce docker-ce-cli containerd.io docker-compose-plugin
usermod -aG docker deploy
```

Log out and reconnect as `deploy`.

## 4. Configure and Launch

Copy the `deploy/` directory from this repository onto `/opt/pass-go` (or clone the repo):

```bash
mkdir -p /opt/pass-go && cd /opt/pass-go
# copy deploy/docker-compose.yml, deploy/Caddyfile, deploy/.env.example here
cp .env.example .env
```

Edit `.env` and set your domain and image owner:

```env
DOMAIN=play.example.com
GITHUB_OWNER=your-github-username
TAG=latest
RUST_LOG=info
ALLOWED_ORIGINS=https://play.example.com
MAX_ROOMS=500
SEAT_GRACE_SECS=60
```

Pull and start the stack:

```bash
docker compose pull
docker compose up -d
```

*(To build directly on the VPS from the cloned repository instead of pulling from GHCR, run `docker compose up -d --build` inside `deploy/`.)*

Caddy automatically obtains and renews a Let's Encrypt TLS certificate on the first HTTPS request and proxies both HTTP and WebSocket (`/ws`) traffic to the `app` container.

## 5. Verify & Smoke Test

```bash
curl -fsS https://play.example.com/healthz
# Expected output: ok

docker compose ps
docker compose logs -f app
```

Open `https://play.example.com` in two browser windows, create a room, join via the `/r/<CODE>` share link, and play a few turns to confirm WebSocket and 3D asset delivery.

## 6. Updates & Rollbacks

GitHub Actions automatically builds and pushes `ghcr.io/<OWNER>/pass-go:<tag>` on every `v*` git tag.

To update to a new release tag (best done during quiet periods since in-memory games receive a restart notice and reset):

```bash
cd /opt/pass-go
TAG=v0.2.0 docker compose pull app
TAG=v0.2.0 docker compose up -d app
```

To roll back to a previous version:

```bash
TAG=v0.1.0 docker compose pull app
TAG=v0.1.0 docker compose up -d app
```

## 7. Log Rotation & Automatic Restart

Both `app` and `caddy` services in `deploy/docker-compose.yml` are configured with:
- `restart: unless-stopped` (survives VPS reboots and crashes)
- `logging.driver: json-file` with `max-size: "10m"` and `max-file: "3"` (capped at 30 MB per container).
- `app` runs as `nonroot:nonroot` on a `read_only: true` root filesystem with `no-new-privileges:true` and a built-in `--healthcheck` probe.
