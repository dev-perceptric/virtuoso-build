#!/bin/sh
# Writes one database backup into /backups and, when a bucket is set, copies it off this server.
# Usage: vb-backup          one backup now
#        vb-backup daily    one backup a day, for the backup container
set -eu
DIR="${BACKUP_DIR:-/backups}"

backup_once() {
	file="$DIR/vb-automations-$(date +%F).dump"
	pg_dump -Fc -f "$file.part" && mv "$file.part" "$file" || { rm -f "$file.part"; echo "BACKUP FAILED: the database could not be saved"; return 1; }
	echo "backup written: $file ($(du -h "$file" | cut -f1))"
	find "$DIR" -name 'vb-automations-20*.dump' -mtime "+${BACKUP_KEEP_DAYS:-7}" -delete
	if [ -z "${BACKUP_S3_BUCKET:-}" ]; then
		echo "no BACKUP_S3_BUCKET set: this backup is only on this server"
		return 0
	fi
	curl -fsS --retry 3 --retry-delay 10 --aws-sigv4 "aws:amz:${BACKUP_S3_REGION}:s3" \
		-K - -T "$file" "${BACKUP_S3_ENDPOINT%/}/${BACKUP_S3_BUCKET}/$(basename "$file")" <<-EOF || { echo "BACKUP COPY FAILED: the backup is only on this server"; return 1; }
		user = "${BACKUP_S3_ACCESS_KEY_ID}:${BACKUP_S3_SECRET_ACCESS_KEY}"
	EOF
	echo "backup copied to object storage"
}

if [ "${1:-}" != "daily" ]; then
	backup_once
	exit
fi
while true; do
	if backup_once; then sleep 86400; else sleep 3600; fi
done
