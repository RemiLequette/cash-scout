#!/usr/bin/env bash
# Proves the off-site copy can be restored: takes the latest snapshot, restores the newest
# dump into a throwaway PostgreSQL container and checks it holds data. Touches no real data.
# Usage: scripts/restore-check.sh      Run it monthly.
set -euo pipefail
cd "$(dirname "$0")/.."
set -a; . ./.env; set +a
: "${RESTIC_REPOSITORY:?set RESTIC_REPOSITORY in .env}"
: "${RESTIC_PASSWORD:?set RESTIC_PASSWORD in .env}"
: "${POSTGRES_USER:?set POSTGRES_USER in .env}"

here="$(pwd)"
work="$(mktemp -d "$here/restore-check.XXXXXX")"
name="cash-scout-restore-check-$$"
cleanup() { docker rm -f "$name" >/dev/null 2>&1 || true; rm -rf "$work"; }
trap cleanup EXIT

args=(--rm -e RESTIC_PASSWORD -e AWS_ACCESS_KEY_ID -e AWS_SECRET_ACCESS_KEY -e AWS_DEFAULT_REGION
  -v "$work:/restore")
repo="$RESTIC_REPOSITORY"
if [[ "$repo" != *:* ]]; then
  args+=(-v "$(cd "$repo" && pwd):/repo")
  repo=/repo
fi
MSYS_NO_PATHCONV=1 docker run "${args[@]}" -e "RESTIC_REPOSITORY=$repo" restic/restic:0.18.0 \
  restore latest --host cash-scout --target /restore --include /backups

dump="$(ls -1t "$work"/backups/*.dump | head -n 1)"
echo "Checking $(basename "$dump")"

docker run -d --name "$name" -e POSTGRES_USER="$POSTGRES_USER" -e POSTGRES_PASSWORD=check -e POSTGRES_DB=check postgres:18-alpine >/dev/null
until docker exec "$name" pg_isready -U "$POSTGRES_USER" -d check >/dev/null 2>&1; do sleep 1; done
# Roles belong to the server, not to the dump: create the one the dump grants rights to
# (migration 0002), as the application's first start does.
docker exec "$name" psql -U "$POSTGRES_USER" -d check -c "CREATE ROLE cashscout_app NOLOGIN NOSUPERUSER NOBYPASSRLS" >/dev/null
docker exec -i "$name" pg_restore -U "$POSTGRES_USER" -d check --no-owner < "$dump"

q() { docker exec "$name" psql -U "$POSTGRES_USER" -d check -tAc "$1"; }
tables="$(q "select count(*) from information_schema.tables where table_schema = 'public'")"
books="$(q "select count(*) from book")"
entries="$(q "select count(*) from journal_entry")"
echo "tables=$tables books=$books journal_entries=$entries"
[ "$tables" -gt 0 ] && [ "$books" -gt 0 ] || { echo "Restore check FAILED: the dump holds no data"; exit 1; }
echo "Restore check passed"
