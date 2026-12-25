#!/usr/bin/env bash
# Runs on the OVH server from GitHub Actions after deploy/ovh is copied to /docker/vb-automations.
# Reads a GHCR pull token on stdin, and VB_IMAGE and VB_POSTGRES_IMAGE from the environment.
# Makes secrets once, writes .env, pulls the image and starts the stack (project "vb-automations").
set -euo pipefail
cd /docker/vb-automations
: "${VB_IMAGE:?VB_IMAGE is required}"
: "${VB_POSTGRES_IMAGE:=$(sed -n 's/^VB_POSTGRES_IMAGE=//p' .env 2>/dev/null || true)}"
: "${VB_POSTGRES_IMAGE:?VB_POSTGRES_IMAGE is required}"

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
# AP_VB_EMBED_API_KEY=... (Knowledge search by meaning. Knowledge is on, AP_VB_LIBRARY=false turns it off)
# AP_VB_NOTION=true (Notion pages in Knowledge, off when missing)
# AP_VB_GITHUB=true (GitHub documentation, issues and pull requests in Knowledge, off when missing)
# AP_VB_CONFLUENCE=true (Confluence spaces in Knowledge, off when missing)
# AP_VB_SLACK=true (Chat searches Slack and answers in Slack, off when missing, needs AP_VB_SAFE_ACTIONS)
# AP_VB_SAFE_ACTIONS=false, AP_VB_AI_LIMITS=false (approvals and AI use, both on when missing)
# AP_VB_SHARED_CHATS=false (turns off shared chats, on when missing)
# AP_VB_PAID_PLANS=true (plans, limits and payments through Stripe, off when missing)
# AP_FILE_STORAGE_LOCATION=S3, AP_S3_BUCKET=..., AP_S3_ENDPOINT=..., AP_S3_REGION=..., AP_S3_ACCESS_KEY_ID=..., AP_S3_SECRET_ACCESS_KEY=... (original files)
# BACKUP_S3_BUCKET=..., BACKUP_S3_ENDPOINT=..., BACKUP_S3_REGION=..., BACKUP_S3_ACCESS_KEY_ID=..., BACKUP_S3_SECRET_ACCESS_KEY=... (backup copies off this server)
[ -f vb.env ] || touch vb.env
mkdir -p backups

{ cat settings.env secrets.env vb.env; echo "VB_IMAGE=$VB_IMAGE"; echo "VB_POSTGRES_IMAGE=$VB_POSTGRES_IMAGE"; } > .env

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

# A new Postgres image restarts the database, so save it first. Without a good backup nothing changes.
postgres_id=$("${COMPOSE[@]}" ps -q postgres 2>/dev/null || true)
if [ -n "$postgres_id" ] && [ "$(docker inspect -f '{{.Config.Image}}' "$postgres_id")" != "$VB_POSTGRES_IMAGE" ]; then
	saved="backups/before-postgres-change-$(date +%F-%H%M%S).dump"
	"${COMPOSE[@]}" exec -T postgres pg_dump -U vb_automations -Fc vb_automations > "$saved"
	[ -s "$saved" ] || { echo "The backup before the Postgres change is empty. Stopping."; exit 1; }
	echo "Saved $saved before the Postgres change"
fi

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
