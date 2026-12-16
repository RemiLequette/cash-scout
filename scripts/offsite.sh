#!/usr/bin/env bash
# Sends backups/ and .env to an encrypted restic repository, applies the retention
# (7 daily, 4 weekly, 12 monthly) and pings a monitor. Runs restic from its Docker image.
# Usage: scripts/offsite.sh      Cron: 15 3 * * * scripts/backup.sh && scripts/offsite.sh
# Settings (in .env): RESTIC_REPOSITORY, RESTIC_PASSWORD, and for S3 the AWS_* keys;
# optional HEALTHCHECK_URL. A repository without ':' is a folder of this clone (tests).
set -euo pipefail
cd "$(dirname "$0")/.."
set -a; . ./.env; set +a
: "${RESTIC_REPOSITORY:?set RESTIC_REPOSITORY in .env (docs/deployment.md)}"
: "${RESTIC_PASSWORD:?set RESTIC_PASSWORD in .env}"

ping() { [ -z "${HEALTHCHECK_URL:-}" ] || curl -fsS -m 10 --retry 3 -o /dev/null "$HEALTHCHECK_URL$1" || true; }
trap 'ping /fail' ERR
ping /start
echo "$(date -Is) off-site copy: start"

here="$(pwd)"
args=(--rm -e RESTIC_PASSWORD -e AWS_ACCESS_KEY_ID -e AWS_SECRET_ACCESS_KEY -e AWS_DEFAULT_REGION
  -v "$here/backups:/backups:ro" -v "$here/.env:/config/.env:ro")
repo="$RESTIC_REPOSITORY"
if [[ "$repo" != *:* ]]; then
  mkdir -p "$repo"
  args+=(-v "$(cd "$repo" && pwd):/repo")
  repo=/repo
fi
restic() { MSYS_NO_PATHCONV=1 docker run "${args[@]}" -e "RESTIC_REPOSITORY=$repo" restic/restic:0.18.0 "$@"; }

restic cat config >/dev/null 2>&1 || restic init
restic backup --quiet --host cash-scout --tag nightly --exclude '*.log' --exclude '*.tmp' /backups /config
restic forget --quiet --host cash-scout --keep-daily 7 --keep-weekly 4 --keep-monthly 12 --prune
restic check --quiet --read-data-subset=5%
ping ""
echo "$(date -Is) off-site copy: done"
