#!/usr/bin/env bash
# Runs on the OVH server from GitHub Actions after deploy/ovh is copied to /docker/vb-automations.
# Reads a GHCR pull token on stdin and VB_IMAGE from the environment.
# Makes secrets once, writes .env, pulls the image and starts the stack (project "vb-automations").
set -euo pipefail
cd /docker/vb-automations
: "${VB_IMAGE:?VB_IMAGE is required}"

umask 077
if [ ! -f secrets.env ]; then
	{
		echo "AP_ENCRYPTION_KEY=$(openssl rand -hex 16)"
		echo "AP_JWT_SECRET=$(openssl rand -hex 32)"
		echo "POSTGRES_PASSWORD=$(openssl rand -hex 32)"
		echo "REDIS_PASSWORD=$(openssl rand -hex 32)"
	} > secrets.env
	echo "Created secrets.env. Copy AP_ENCRYPTION_KEY to the password manager: losing it loses every saved connection."
fi
# vb.env is filled by hand and only lives on the server:
# AP_VB_INTERNAL_TOKEN=..., AP_VB_AGENT_URL=..., AP_SENTRY_DSN=..., AP_VB_PLATFORM_ID=... (optional)
# AP_GOOGLE_CLIENT_ID=..., AP_GOOGLE_CLIENT_SECRET=... (Google sign-in)
# AP_VB_COMPANY_SPACES=true, AP_VB_BETTER_AUTH=true (both off when missing, see docs/vb/runbook.md first)
# AP_SMTP_HOST=..., AP_SMTP_PORT=..., AP_SMTP_USERNAME=..., AP_SMTP_PASSWORD=..., AP_SMTP_SENDER_EMAIL=... (email)
[ -f vb.env ] || touch vb.env
mkdir -p backups

{ cat settings.env secrets.env vb.env; echo "VB_IMAGE=$VB_IMAGE"; } > .env

COMPOSE=(docker compose -p vb-automations -f docker-compose.yaml)
"${COMPOSE[@]}" config -q

if [ ! -t 0 ]; then
	token=$(cat)
	if [ -n "$token" ]; then
		printf '%s' "$token" | docker login ghcr.io -u vb-deploy --password-stdin >/dev/null
	fi
fi
"${COMPOSE[@]}" pull -q
docker logout ghcr.io >/dev/null 2>&1 || true
"${COMPOSE[@]}" up -d --remove-orphans
"${COMPOSE[@]}" restart site >/dev/null 2>&1 || true

for i in $(seq 1 60); do
	if "${COMPOSE[@]}" exec -T app curl -fsS http://127.0.0.1/api/v1/health >/dev/null 2>&1; then
		echo "VirtuosoBuild is up"; break
	fi
	[ "$i" = 60 ] && { "${COMPOSE[@]}" ps; "${COMPOSE[@]}" logs --tail 80 app; exit 1; }
	sleep 5
done
docker image prune -f --filter "label=org.opencontainers.image.source=https://github.com/dev-perceptric/virtuoso-build" >/dev/null || true
"${COMPOSE[@]}" ps --format 'table {{.Service}}\t{{.Status}}'
