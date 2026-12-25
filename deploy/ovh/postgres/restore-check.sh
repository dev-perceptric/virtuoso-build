#!/bin/sh
# Practises a restore: loads a backup into a throwaway database, compares it with the live one, then drops it.
# Usage: vb-restore-check [file]    without a file it takes the newest backup
set -eu
DIR="${BACKUP_DIR:-/backups}"
file="${1:-$(ls -t "$DIR"/*.dump | head -1)}"
db="vb_restore_check"
live="${PGDATABASE:?PGDATABASE missing}"
echo "Restoring $file into $db"
dropdb --if-exists "$db"
trap 'dropdb --if-exists "$db"' EXIT
createdb "$db"
pg_restore --no-owner --exit-on-error -d "$db" "$file"
for table in user platform project flow flow_version app_connection vb_source vb_document vb_piece vb_piece_vector; do
	count="SELECT CASE WHEN to_regclass('\"$table\"') IS NULL THEN 'missing' ELSE (xpath('/row/c/text()', query_to_xml('SELECT count(*) AS c FROM \"$table\"', false, true, '')))[1]::text END"
	printf '%-16s live %-10s backup %s\n' "$table" "$(psql -d "$live" -Atc "$count")" "$(psql -d "$db" -Atc "$count")"
done
echo "RESTORE OK"
