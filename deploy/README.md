# Deployment

TrailLedger runs on a self-hosted [Supabase](https://supabase.com/docs/guides/self-hosting/docker)
stack on `the server` (server), published at **https://trailledger.deathgrab.com**
through a Cloudflare Tunnel. No ports are opened on the router or the server's LAN address.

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

```bash
npx expo export --platform web
tar -C dist -cf - . | ssh server 'cd ~/trailledger && rm -rf web.new && mkdir web.new \
  && tar -C web.new -xf - && rsync -a --delete web.new/ web/ && rm -rf web.new'
```

## Database migrations

Files in `supabase/migrations/` are applied in order, as `supabase_admin`:

```bash
scp supabase/migrations/<file>.sql server:trailledger/migrations/
ssh server "cd ~/trailledger/supabase && docker compose exec -T db \
  psql -U supabase_admin -d postgres -v ON_ERROR_STOP=1 -f - < ../migrations/<file>.sql"
```

Each has a rolled-back smoke test in `supabase/tests/`; run it the same way with
`-v ON_ERROR_STOP=0 -v ON_ERROR_ROLLBACK=on` and compare against the EXPECT lines.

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

Email sign-in is off (`ENABLE_EMAIL_SIGNUP=false`) until SMTP is configured
(`SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_ADMIN_EMAIL`, `SMTP_SENDER_NAME`).
Phone sign-in is off.
