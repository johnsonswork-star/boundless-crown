# Boundless Crown server

Cloudflare Workers + D1 backend for **Endless** (Versus) mode. Challenge stays single-player and never talks to this API.

- Free Workers plan. Live rooms use SQLite-backed Durable Objects (allowed on free). Do not upgrade the account from these files.
- Passwords are PBKDF2-SHA-256 + unique salt, hashed in the Worker. They are never stored in plaintext and must never be committed.
- No API tokens, OAuth credentials, or `.dev.vars` belong in git. The client is given only a public URL.

## Public URLs

The same Worker source and the same D1 database are served at:

- `https://boundless-crown-api.pages.dev` — the URL the game client uses (one-label `pages.dev` host, reachable from more networks).
- `https://boundless-crown.johnsonswork.workers.dev` — also deployed, same API.

## Deploy

GitHub Actions publishes the Worker script `boundless-crown` (`https://boundless-crown.johnsonswork.workers.dev`) from this folder. The workflow stays on the Cloudflare free plan.

### When a deploy runs

`.github/workflows/deploy-worker.yml` deploys when:

- a push to `main` changes `server/**`, or
- someone starts **Actions → Deploy Worker → Run workflow** with the branch set to `main`.

A push to any other branch does not deploy. `workflow_dispatch` from a branch other than `main` stops before Wrangler runs. Pull requests run `.github/workflows/check-worker.yml`, which executes `wrangler deploy --dry-run` and does not receive `CLOUDFLARE_API_TOKEN` or `CLOUDFLARE_ACCOUNT_ID`.

On main, the deploy step is `cloudflare/wrangler-action@v4.1.3` with `workingDirectory: server`, Wrangler `4.169.0`, and:

```
wrangler deploy --config wrangler.toml
```

`wrangler.toml` has no `routes` and no custom domains. The script name is `boundless-crown`, served on its workers.dev hostname. The bindings uploaded with it are the existing D1 database `boundless-crown` and the SQLite Durable Object `RegionRoom`.

A failed `wrangler deploy` stops the job and leaves the previous Worker version active. After a successful deploy, the workflow requests `GET /v1/health` and expects `"ok": true`, `"service": "boundless-crown"`, `"plan": "free"`, and `"realtime": true`. If that smoke check fails, the new version is already live and was not rolled back.

If either repository secret is missing, the workflow skips the upload, prints a warning, and exits successfully. The live Worker is left as it was.

### Add the two secrets

On GitHub: **Settings → Secrets and variables → Actions → New repository secret**.

- `CLOUDFLARE_API_TOKEN` — API token from the Cloudflare **Edit Cloudflare Workers** template, limited to this account. Use an API token, not the global API key.
- `CLOUDFLARE_ACCOUNT_ID` — account ID from the Cloudflare dashboard. Do not commit the value.

The Worker binds D1. If a deploy fails with a D1 authorization error, add **Account → D1 → Edit** on that same token. Leave the account on the free plan (SQLite Durable Objects are already allowed; the paid key-value Durable Object backend stays off).

An edit that only touches `.github/workflows/deploy-worker.yml` does not match `server/**`. After that kind of change lands on `main`, start **Run workflow** on `main`.

### D1 is not migrated from CI

`server/` has no Wrangler D1 migrations directory (`migrations/`), and `wrangler.toml` does not set `migrations_dir`. `schema.sql`, `schema-v25.sql`, and `schema-v27.sql` are manual scripts. `schema-v25.sql` is not safe to re-run, because `ALTER TABLE ... ADD COLUMN` fails once the column exists. There is no separate test D1, so Actions does not run `wrangler d1 migrations apply --remote` and does not execute those SQL files.

The `[[migrations]]` block in `wrangler.toml` is the Durable Object migration tag `v25` for `RegionRoom`. `wrangler deploy` sends that existing tag with the script. It is the Durable Object migration, not a D1 migration. Apply schema changes yourself, and only when you mean to change production:

```
export WRANGLER_CACHE_DIR=/home/box/.cache/wrangler
npx wrangler d1 execute boundless-crown --remote --file=schema.sql
```

### Pages host the game calls

The game client calls `https://boundless-crown-api.pages.dev`. That hostname is the Pages project `boundless-crown-api` (`wrangler-pages.toml`, `public/_worker.js`). Publish it from this folder when the game should take a new server build:

```
export WRANGLER_CACHE_DIR=/home/box/.cache/wrangler
npx wrangler pages deploy public --project-name=boundless-crown-api --commit-dirty=true --branch=main
```

`public/_worker.js` is a symlink to `src/worker.js` (Pages advanced-mode entry).

### Manual Worker deploy

From this folder, with wrangler already logged in on the free account:

```
export WRANGLER_CACHE_DIR=/home/box/.cache/wrangler
npx wrangler deploy
```

## v25 realtime and city spawn

- `RegionRoom` is a SQLite-backed Durable Object (Workers Free allows this backend). WebSockets use the hibernation API.
- Signup may include `{ cell: { lat, lon } }` already snapped to 0.2°. The Worker re-snaps and stores only that cell plus the world spawn. It ignores any other location fields. If `cell` is omitted, spawn is random and no cell is stored.
- Realm lists and WebSocket presence never include the cell or any place name.

## QA cleanup (v26)

Smoke and Playwright accounts must use the `Qa` prefix (and a far test cell, not a real city). After a run, delete them from production D1 so the shared world stays empty:

```
export WRANGLER_CACHE_DIR=/home/box/.cache/wrangler
npx wrangler d1 execute boundless-crown --remote --command "SELECT name FROM kingdoms ORDER BY name;"
# then delete matching test rows (sessions and saves for those ids too). Never delete a kingdom you can confirm is a real player.
```

There is no separate test D1 in this step; prefer deleting `Qa*` afterwards over leaving leftovers in the live world.

## Shared zones (v27)
Endless kingdoms fight over the same land parcels. The D1 `zones` table (see `schema-v27.sql`) stores ownership, banner contests, governing-building HP, and a leftover-building snapshot. Region 0 (the kingdom castle) is never stored. Region rooms include nearby zones in the `hello` payload and relay `zpub` / `zact` / `zup` over the existing WebSocket. Wild land has no Hall; a Hall is paid and builder-built after a claim. Until a Hall stands, a rival can retake the owned zone with a banner. After it stands, the Hall must be destroyed to take the zone and leftover buildings.

