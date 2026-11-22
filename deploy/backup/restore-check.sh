#!/bin/sh
# Proves a backup can actually be restored, without touching the live database.
#
# Starts a throwaway Postgres container from the same Supabase image, restores
# the dump into it, and compares row counts with the backup's MANIFEST. Also
# checks file checksums and that every photo the database knows about is in
# the backup. Exits non-zero if anything doesn't match.
#
#   restore-check.sh                      # newest backup
#   restore-check.sh /path/to/daily/2026-11-22

set -eu

TL_HOME="${TL_HOME:-$HOME/trailledger}"
[ -f "$TL_HOME/backup.env" ] && . "$TL_HOME/backup.env"
BACKUP_DIR="${BACKUP_DIR:-/media/incoming/trailledger-backups}"
B="$(readlink -f "${1:-$BACKUP_DIR/latest}")"
NAME="trailledger-restore-check"
LOG="$BACKUP_DIR/restore-check.log"
FAILS="$BACKUP_DIR/.restore-check.fail"

[ -f "$B/MANIFEST" ] || { echo "No backup at $B" >&2; exit 1; }
echo "Checking $B"

# 1. Checksums.
(cd "$B" && sed -n '/^sha256$/,$p' MANIFEST | tail -n +2 | sha256sum -c --quiet) || { echo "FAIL: checksum mismatch" >&2; exit 1; }
echo "ok   checksums"

IMAGE="$(grep '^postgres_image ' "$B/MANIFEST" | cut -d' ' -f2)"
[ -n "$IMAGE" ] || IMAGE="$(docker inspect --format '{{.Config.Image}}' supabase-db)"

cleanup() { docker rm -f "$NAME" >/dev/null 2>&1 || true; }
trap cleanup EXIT
cleanup
rm -f "$FAILS"

# 2. Throwaway database (no ports published, removed on exit).
docker run -d --name "$NAME" -e POSTGRES_PASSWORD="$(head -c 18 /dev/urandom | base64 | tr -dc A-Za-z0-9)" \
  "$IMAGE" >/dev/null
# No -i: queries must not swallow the stdin of the loops that call them.
q() { docker exec "$NAME" psql -U supabase_admin -d postgres -v ON_ERROR_STOP=1 -At "$@"; }

# The image runs its init scripts and restarts once; wait until it stays up.
ready=0
for _ in $(seq 1 90); do
  if q -c 'select 1' >/dev/null 2>&1; then
    ready=$((ready + 1))
    [ "$ready" -ge 3 ] && break
  else
    ready=0
  fi
  sleep 2
done
[ "$ready" -ge 3 ] || { echo "FAIL: scratch database did not start" >&2; docker logs --tail 30 "$NAME" >&2; exit 1; }
echo "ok   scratch database up ($IMAGE)"

# 3. Restore. Roles first: the live stack creates a few (realtime, functions)
# that a bare image lacks. Roles the image already has just report "already exists".
docker exec -i "$NAME" psql -U supabase_admin -d postgres -q <"$B/roles.sql" >/dev/null 2>&1 || true
# A fresh Supabase database already has its own schemas, so --clean replaces them.
docker exec -i "$NAME" pg_restore -U supabase_admin -d postgres --clean --if-exists --no-comments \
  <"$B/postgres.dump" >"$LOG" 2>&1 || true
errors="$(grep -c 'error:' "$LOG" || true)"
status=0
if [ "$errors" -eq 0 ]; then
  echo "ok   pg_restore finished without errors"
else
  echo "FAIL pg_restore reported $errors error(s):"
  grep 'error:' "$LOG" | sed 's/^pg_restore: error: /       /' | sort | uniq -c | head -n 10
  status=1
fi

# 4. Row counts must match what was in the live database at backup time.
grep '^rows_' "$B/MANIFEST" | while read -r key expected; do
  table="${key#rows_}"
  case "$table" in *.*) ;; *) table="public.$table" ;; esac
  actual="$(q -c "select count(*) from $table" 2>/dev/null || echo missing)"
  if [ "$actual" = "$expected" ]; then
    echo "ok   $table: $actual"
  else
    echo "FAIL $table: expected $expected, restored $actual"
    echo fail >>"$FAILS"
  fi
done
if [ -f "$FAILS" ]; then
  rm -f "$FAILS"
  status=1
fi

# 5. Every photo the database lists is in the backup's files.
missing=0
for path in $(q -c "select name from storage.objects where bucket_id = 'trail-photos'"); do
  [ -n "$(find "$B/storage" -path "*/trail-photos/$path*" -print -quit)" ] || missing=$((missing + 1))
done
if [ "$missing" -eq 0 ]; then echo "ok   every photo in the database has its file"; else echo "FAIL $missing photo file(s) missing"; status=1; fi

if [ "$status" -eq 0 ]; then
  echo "PASS: $B restores cleanly"
else
  echo "FAIL: see above"
  # Same alarm as a failed backup (see PING_URL in backup.env).
  [ -n "${PING_URL:-}" ] && curl -fsS -m 10 --retry 3 -o /dev/null "$PING_URL/fail" || true
fi
exit "$status"
