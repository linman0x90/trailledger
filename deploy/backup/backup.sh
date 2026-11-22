#!/bin/sh
# Nightly TrailLedger backup: database, photos and server config.
#
# Each run writes a dated folder under $BACKUP_DIR/daily:
#   postgres.dump     the app database (pg_dump custom format; restore with pg_restore)
#   roles.sql         database roles, including password hashes
#   storage/          photo files (unchanged files are hard links to the previous night, so they take no extra space)
#   config.tar.gz     .env (all secrets), compose override, Caddyfile, database init scripts
#   MANIFEST          row counts and checksums, used by restore-check.sh
#
# Sunday's backup is also kept as a weekly, and the 1st of the month as a monthly.
# Settings can be overridden in ~/trailledger/backup.env (see backup.env.example).
# Runs from cron; see deploy/README.md.

set -eu
umask 077

TL_HOME="${TL_HOME:-$HOME/trailledger}"
[ -f "$TL_HOME/backup.env" ] && . "$TL_HOME/backup.env"
BACKUP_DIR="${BACKUP_DIR:-/media/incoming/trailledger-backups}"
KEEP_DAILY="${KEEP_DAILY:-14}"
KEEP_WEEKLY="${KEEP_WEEKLY:-8}"
KEEP_MONTHLY="${KEEP_MONTHLY:-12}"
# Optional: a URL to request on success (e.g. a healthchecks.io check), and on failure with /fail appended.
PING_URL="${PING_URL:-}"

SUPABASE="$TL_HOME/supabase"
STAMP="$(date +%Y-%m-%d)"
LOG="$BACKUP_DIR/backup.log"

log() { printf '%s %s\n' "$(date '+%Y-%m-%d %H:%M:%S')" "$*" | tee -a "$LOG"; }

ping() {
  [ -n "$PING_URL" ] || return 0
  curl -fsS -m 10 --retry 3 -o /dev/null "$PING_URL$1" || true
}

fail() {
  log "FAILED: $*"
  ping /fail
  exit 1
}

mkdir -p "$BACKUP_DIR/daily" "$BACKUP_DIR/weekly" "$BACKUP_DIR/monthly"

# Never run twice at once (e.g. a slow night overlapping a manual run).
exec 9>"$BACKUP_DIR/.lock"
flock -n 9 || fail "another backup is still running"

WORK="$BACKUP_DIR/daily/$STAMP.partial"
FINAL="$BACKUP_DIR/daily/$STAMP"
rm -rf "$WORK"
mkdir -p "$WORK"
log "starting backup $STAMP"

cd "$SUPABASE" || fail "missing $SUPABASE"
dc() { docker compose exec -T db "$@"; }

# 1. Database.
dc pg_dump -U supabase_admin -d postgres --format=custom --compress=6 >"$WORK/postgres.dump" ||
  fail "pg_dump"
dc pg_dumpall -U supabase_admin --roles-only >"$WORK/roles.sql" || fail "pg_dumpall --roles-only"
# A dump that pg_restore can't list is no backup at all.
dc pg_restore --list <"$WORK/postgres.dump" >/dev/null || fail "dump is unreadable"

# 2. Photos. Hard-link anything unchanged since the newest earlier backup.
PREV="$(find "$BACKUP_DIR/daily" -mindepth 1 -maxdepth 1 -type d ! -name '*.partial' ! -name "$STAMP" | sort | tail -n 1)"
if [ -n "$PREV" ] && [ -d "$PREV/storage" ]; then
  rsync -a --delete --link-dest="$PREV/storage" "$SUPABASE/volumes/storage/" "$WORK/storage/" || fail "rsync photos"
else
  rsync -a --delete "$SUPABASE/volumes/storage/" "$WORK/storage/" || fail "rsync photos"
fi

# 3. Config and secrets needed to rebuild the server.
tar -czf "$WORK/config.tar.gz" -C "$TL_HOME" --exclude=supabase/volumes/db/data \
  supabase/.env \
  supabase/docker-compose.trailledger.yml \
  supabase/volumes/proxy/trailledger/Caddyfile \
  supabase/volumes/db ||
  fail "tar config"

# 4. Manifest: what a restore should reproduce.
{
  echo "backup $STAMP"
  echo "created $(date -Iseconds)"
  echo "postgres_image $(docker inspect --format '{{.Config.Image}}' supabase-db)"
  echo "photo_files $(find "$WORK/storage" -type f ! -name .gitkeep | wc -l)"
  dc psql -U supabase_admin -d postgres -At -F ' ' -c "
    select 'rows_' || t, n from (
      select 'auth.users' as t, count(*) as n from auth.users
      union all select 'profiles', count(*) from public.profiles
      union all select 'groups', count(*) from public.groups
      union all select 'group_members', count(*) from public.group_members
      union all select 'trails', count(*) from public.trails
      union all select 'trail_groups', count(*) from public.trail_groups
      union all select 'notes', count(*) from public.notes
      union all select 'photos', count(*) from public.photos
      union all select 'maintenance_logs', count(*) from public.maintenance_logs
      union all select 'kudos', count(*) from public.kudos
      union all select 'storage.objects', count(*) from storage.objects
    ) c order by 1" || fail "row counts"
  echo "sha256"
  (cd "$WORK" && sha256sum postgres.dump roles.sql config.tar.gz)
} >"$WORK/MANIFEST"

# Running again the same day replaces that day's backup.
rm -rf "$FINAL"
mv "$WORK" "$FINAL"
ln -sfn "daily/$STAMP" "$BACKUP_DIR/latest"

# 5. Keep weeklies (Sundays) and monthlies (the 1st) as hard-linked copies.
[ "$(date +%u)" = 7 ] && [ ! -e "$BACKUP_DIR/weekly/$STAMP" ] && cp -al "$FINAL" "$BACKUP_DIR/weekly/$STAMP"
[ "$(date +%d)" = 01 ] && [ ! -e "$BACKUP_DIR/monthly/$STAMP" ] && cp -al "$FINAL" "$BACKUP_DIR/monthly/$STAMP"

# 6. Prune: keep the newest N of each.
prune() {
  find "$BACKUP_DIR/$1" -mindepth 1 -maxdepth 1 -type d ! -name '*.partial' | sort -r | tail -n +"$(($2 + 1))" |
    while read -r old; do
      rm -rf "$old"
      log "pruned $old"
    done
}
prune daily "$KEEP_DAILY"
prune weekly "$KEEP_WEEKLY"
prune monthly "$KEEP_MONTHLY"
# Leftovers from runs that died part-way.
find "$BACKUP_DIR/daily" -mindepth 1 -maxdepth 1 -type d -name '*.partial' ! -name "$STAMP.partial" -exec rm -rf {} +

log "done $FINAL ($(du -sh "$FINAL" | cut -f1), photos $(grep '^photo_files' "$FINAL/MANIFEST" | cut -d' ' -f2))"
ping ""
