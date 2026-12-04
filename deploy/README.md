# Deployment

TrailLedger runs on a self-hosted [Supabase](https://supabase.com/docs/guides/self-hosting/docker)
stack on a home server, published at **https://trailledger.deathgrab.com**
through a Cloudflare Tunnel. No ports are opened on the router or the server's LAN address.

The commands below reach the server over SSH as `server`; add a `Host server` entry
with its address to `~/.ssh/config` (or replace `server` with the address).

```
internet ─ Cloudflare ─ tunnel ─ cloudflared ─ caddy:80 ─┬─ /auth/v1 /rest/v1 /storage/v1
                                                          │  /realtime/v1 /functions/v1 /graphql/v1 ─ api-gw (Supabase)
                                                          └─ everything else ─ web app (~/trailledger/web)
```

## Layout on the server

```
~/trailledger/
  supabase/                         official Supabase docker/ files (from setup.sh)
    .env                            all secrets — chmod 600, never commit
    docker-compose.trailledger.yml  ← deploy/docker-compose.trailledger.yml
    volumes/proxy/trailledger/Caddyfile ← deploy/Caddyfile
  web/                              static web build (npx expo export --platform web)
  src/supabase/                     sparse clone used for the initial setup
```

The override is enabled with `sh run.sh config add trailledger`, which adds it to `COMPOSE_FILE` in `.env`.

## Common commands (on the server, in `~/trailledger/supabase`)

```bash
sh run.sh start            # start / apply config changes
docker compose ps          # status
docker compose logs -f auth caddy cloudflared
```

## Updating the config files

Edit them here, then copy them up and restart the affected services:

```bash
scp deploy/docker-compose.trailledger.yml server:trailledger/supabase/
scp deploy/Caddyfile server:trailledger/supabase/volumes/proxy/trailledger/
ssh server "cd ~/trailledger/supabase && sh run.sh start"
```

## Publishing the web app

Build, then copy the files *into* the existing `web/` folder. Don't replace the
folder itself: Caddy's bind mount would keep pointing at the old one.

`npm run build:web` (not a bare `expo export`) also stamps the build's file list into `service-worker.js`, the service
worker that saves the app and offline maps in the browser. Without it, phones that visited before won't pick
up the new version's files for offline use.

The `test -f` checks stop a failed build (which leaves `dist/` without `index.html`) from replacing the live site.

```bash
npm run build:web && test -f dist/index.html && tar -C dist -cf - . | ssh server 'cd ~/trailledger \
  && rm -rf web.new && mkdir web.new && tar -C web.new -xf - && test -f web.new/index.html \
  && rsync -a --delete web.new/ web/ && rm -rf web.new'
```

Caddy sends `Cache-Control: no-cache` for everything except the content-hashed files in `/_expo/static/`, so
Cloudflare re-checks the page and service worker on every request and a deploy is visible immediately.

## Database migrations

Files in `supabase/migrations/` are applied in order, as `supabase_admin`:

```bash
scp supabase/migrations/<file>.sql server:trailledger/migrations/
ssh server "cd ~/trailledger/supabase && docker compose exec -T db \
  psql -U supabase_admin -d postgres -v ON_ERROR_STOP=1 -f - < ../migrations/<file>.sql"
```

Each has a rolled-back smoke test in `supabase/tests/`; run it the same way with
`-v ON_ERROR_STOP=0 -v ON_ERROR_ROLLBACK=on` and compare against the EXPECT lines.

## Backups

`deploy/backup/backup.sh` runs nightly at 3:15 AM from linman's crontab (`deploy/backup/crontab`) and writes to
`/media/incoming/trailledger-backups`. That folder is on raid4, a different array from `/home` (raid2), so losing
either array alone doesn't lose the data. It is **not** off-site: a fire, theft or a bad power surge takes both.

```
trailledger-backups/
  daily/2026-11-22/      postgres.dump  roles.sql  storage/  config.tar.gz  MANIFEST
  weekly/  monthly/      Sunday and 1st-of-month copies (hard links, no extra space)
  latest -> daily/...    backup.log  restore-check-history.log
```

- Kept: 14 dailies, 8 weeklies, 12 monthlies. Photos that didn't change are hard-linked between nights.
- `config.tar.gz` contains `.env` with **every secret** (JWT secret, Google secret, tunnel token). Everything is
  `chmod 700/600`; keep it that way, and encrypt anything copied off the server.
- Every Sunday at 4:30 AM `restore-check.sh` restores the newest backup into a throwaway database container
  (same Supabase image, no ports, deleted afterwards) and checks checksums, row counts and photo files.
  Results go to `restore-check-history.log`.
- Optional: set `PING_URL` in `~/trailledger/backup.env` (see `backup.env.example`) to a free healthchecks.io
  check. It then emails you if a nightly backup fails, doesn't run, or a restore check fails.

Install or update the scripts:

```bash
scp deploy/backup/backup.sh deploy/backup/restore-check.sh server:trailledger/bin/
scp deploy/backup/crontab server:/tmp/trailledger.cron
ssh server "chmod 700 ~/trailledger/bin/*.sh && crontab /tmp/trailledger.cron && rm /tmp/trailledger.cron"
```

Run by hand: `~/trailledger/bin/backup.sh` (a second run the same day replaces that day's backup), and
`~/trailledger/bin/restore-check.sh [backup folder]`.

### Restoring

Rebuilding the server from a backup `B=/media/incoming/trailledger-backups/latest`:

```bash
# 1. Supabase files (setup.sh / sparse clone as originally), then the saved config and secrets.
#    Keeping the same .env keeps existing app installs working (same keys).
tar -xzf $B/config.tar.gz -C ~/trailledger
cd ~/trailledger/supabase

# 2. Start just the database, restore roles, then the data.
docker compose up -d db          # wait until `docker compose ps db` shows healthy
docker compose exec -T db psql -U supabase_admin -d postgres -q < $B/roles.sql      # "already exists" is fine
docker compose exec -T db pg_restore -U supabase_admin -d postgres --clean --if-exists --no-comments < $B/postgres.dump

# 3. Photos, then everything else.
rsync -a $B/storage/ volumes/storage/
sh run.sh start
```

This is the same sequence `restore-check.sh` runs every week, minus the live stack. To recover something deleted
by mistake (one trail, say), don't restore over the live database: run `restore-check.sh`, but first comment out the
`trap cleanup EXIT` line so the scratch container `trailledger-restore-check` stays up. Then copy the rows you need
across with `docker exec trailledger-restore-check psql ...`, and remove it with `docker rm -f trailledger-restore-check`.

## Correcting trail elevations

The app replaces the phone's GPS altitude with USGS terrain heights when a trail is saved, or when it's shared if
the terrain data couldn't be reached at save time. Shared trails still on GPS heights (`trails.elevation_source =
'gps'`) can be fixed by their creator from the trail page, or all at once from here (needs Node 23+ locally):

```bash
ssh server "cd ~/trailledger/supabase && docker compose exec -T db psql -U supabase_admin -d postgres -At -c \
  \"select coalesce(json_agg(json_build_object('id', id, 'name', name, 'path', extensions.st_asgeojson(path)::json)), '[]')
    from public.trails where elevation_source = 'gps'\"" | node scripts/correct-trail-elevations.mjs > fix.sql
# Read fix.sql (one line per trail shows before/after heights), then:
ssh server "cd ~/trailledger/supabase && docker compose exec -T db psql -U supabase_admin -d postgres -f -" < fix.sql
```

Climb, descent and the height range are recomputed by the database when the line changes.

## Site admins

The first person to sign up becomes the site admin. Admins get **Site admin** on the Account page: people and their
roles (member, moderator, admin), every group (as if they owned it), every shared trail (make it public, delete it)
and every photo. The site always keeps at least one admin. If you ever need to make someone an admin by hand:

```bash
ssh server "cd ~/trailledger/supabase && docker compose exec -T db psql -U supabase_admin -d postgres -c \
  \"update public.profiles p set role = 'admin' from auth.users u where u.id = p.id and u.email = 'someone@example.com'\""
```

## Studio (admin dashboard)

Not exposed to the internet. Open an SSH tunnel, then browse to http://localhost:8000:

```bash
ssh -L 8000:127.0.0.1:8000 server
```

Sign in with `DASHBOARD_USERNAME` / `DASHBOARD_PASSWORD` from the server's `.env`.

## Settings in `.env` added for TrailLedger

| Variable | Purpose |
|---|---|
| `GOOGLE_ENABLED`, `GOOGLE_CLIENT_ID`, `GOOGLE_SECRET` | Google sign-in. Redirect URI: `https://trailledger.deathgrab.com/auth/v1/callback` |
| `CLOUDFLARE_TUNNEL_TOKEN` | Token from Cloudflare Zero Trust → Networks → Tunnels |
| `COMPOSE_PROFILES=tunnel` | Starts the cloudflared container once the token is set |

Auth emails (sign-in links, confirmations) go out through the deathgrab.com Google Workspace account:
`SMTP_HOST=smtp.gmail.com`, `SMTP_PORT=587`, `SMTP_USER` = the Workspace account, `SMTP_PASS` = an app password
for it (needs 2-Step Verification), `SMTP_ADMIN_EMAIL=noreply@deathgrab.com` (must be that account or one of its
aliases, or Gmail rewrites the From), `SMTP_SENDER_NAME=TrailLedger`. Limit: about 2,000 emails a day.
`ENABLE_EMAIL_SIGNUP=true`. Phone sign-in is off.

Email sign-in works by code: the app asks for an address, the server emails a 6-digit code, the person types it in
(no links, so it works the same in the browser, the home-screen app and the phone apps). The email's wording lives in
`deploy/email-templates/sign-in-code.html` (Go template; `{{ .Token }}` is the code). Caddy serves it to the auth
server at `http://caddy/email-templates/…` on the Docker network only. To change it:

```bash
scp deploy/email-templates/sign-in-code.html server:trailledger/supabase/volumes/proxy/trailledger/email-templates/
ssh server "cd ~/trailledger/supabase && docker compose restart auth"
```
