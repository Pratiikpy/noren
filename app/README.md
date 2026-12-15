# Noren web app

This is the editor, page viewer, Discover, Studio and landing page for Noren, built with Next.js 16. Every number and every page it shows is read from the chain. The server keeps only two things the chain cannot: paid-link URLs and alert destinations, each sealed at rest with `NOREN_UNLOCK_KEY`.

## Run

```sh
cp .env.example .env.local   # defaults target the Onyx testnet
npm install
npm run dev                  # http://localhost:3000
```

Before every run and build, `npm run dev` and `npm run build` copy the home-realm template from `../gno/r/home` into the app (`scripts/sync-template.mjs`). The code the editor deploys is therefore always the code that was tested.

Checks:

```sh
npm test            # vitest: server, chain readers, costs, editor logic
npm run typecheck
npm run lint
```

The integration suites (`*.int.test.ts`) skip unless a chain is running (`scripts/dev-chain.sh`) or `NOREN_ONYX=1` is set, so a green `npm test` alone does not mean they ran. Node 22.16 or later.13 or newer is needed (the server uses `node:sqlite`).

## Production

```sh
NEXT_PUBLIC_SITE_URL=https://your-domain.example npm run build
NOREN_SITE_ORIGIN=https://your-domain.example NOREN_TRUSTED_PROXY_HOPS=1 NOREN_UNLOCK_KEY=<32 bytes, base64> npm start
```

Run it behind a reverse proxy that sets `X-Forwarded-For`, keep the Node port closed to the internet, and run exactly one instance: rate limits and the alert worker live in the process. Every chain read has a deadline and is retried, so a slow gno.land node shows visitors a "not answering" screen within seconds rather than hanging.

### On Vercel

1. Import the repository and set **Root Directory** to `app`.
2. Add a Turso database from the project's **Storage** tab. It fills in `TURSO_DATABASE_URL` and `TURSO_AUTH_TOKEN`; the store keeps paid-link addresses and alert settings there, because a serverless function's disk does not last between requests.
3. Set `NEXT_PUBLIC_SITE_URL` and `NOREN_SITE_ORIGIN` to the deployment's https origin, `NOREN_TRUSTED_PROXY_HOPS=1`, `NOREN_UNLOCK_KEY` (32 random bytes, base64) and `CRON_SECRET` (any long random string). The `NEXT_PUBLIC_*` chain settings from `.env.example` default to the Onyx testnet.
4. For alerts every few minutes, set the repository variable `NOREN_SITE_URL` and the secret `NOREN_CRON_SECRET` (the same value as `CRON_SECRET`); `.github/workflows/alerts.yml` then calls `/api/cron/alerts`. Vercel Cron also calls it once a day.

Rate limits are kept in each server instance's memory, so on a host that runs several instances they are per instance rather than global.

## Configuration

Every variable is described in [.env.example](.env.example). The ones that matter:

| Variable | Default | Meaning |
|---|---|---|
| `NEXT_PUBLIC_CHAIN_ID`, `NEXT_PUBLIC_RPC_URL`, `NEXT_PUBLIC_GNOWEB_URL` | Onyx | The chain the app reads and asks Adena to sign on |
| `NEXT_PUBLIC_RPC_URLS` | | More RPC endpoints for reads, comma-separated: one that times out or answers 5xx rests for 30 s while the others take over. On onyx both public names reach the same load balancer, so this matters where a second provider exists |
| `NEXT_PUBLIC_HUB_PATH` | `gno.land/r/nym-noren001/hub/v6` | The current hub |
| `NEXT_PUBLIC_PREVIOUS_HUB_PATHS` | `gno.land/r/nym-noren001/hub/v5,…/hub/v4,…/hub/v3,…/hub/v2` | Earlier hubs whose pages, unlocks and history are carried forward. Set it empty on a fresh chain |
| `NEXT_PUBLIC_SITE_URL` | | The public https origin, baked into the sitemap, canonical links and share cards. A production build stops without it (`NOREN_LOCAL_BUILD=1` allows a local test build) |
| `INDEXER_URL` | Onyx indexer | Studio history and alerts. Figures are checked against the chain before they are shown as final |
| `NOREN_UNLOCK_KEY` | | 32 random bytes in base64. Seals paid-link URLs and Discord webhooks. Without it, paid links and alerts are off |
| `NOREN_SITE_ORIGIN` | | The site's https origin. It is signed into every owner and buyer proof. Required in production |
| `NOREN_TRUSTED_PROXY_HOPS` | `0` | Reverse proxies in front of the app, for per-client rate limits. Required (usually `1`) in production |
| `NOREN_TELEGRAM_BOT_TOKEN` | | Turns on Telegram alerts |
| `NOREN_DATA_DIR` | `app/.data` | Where the server keeps its SQLite file (sealed paid-link addresses, alert settings). It is the only copy: set `NOREN_BACKUP_DIR` |
| `NOREN_BACKUP_DIR` | | Where the server writes a consistent copy of that file every `NOREN_BACKUP_HOURS` (6), keeping the newest `NOREN_BACKUP_KEEP` (14). Sync it off the server. To restore: stop the server, copy one copy to `$NOREN_DATA_DIR/noren.db` (removing the `-wal` and `-shm` files) and start it with the same `NOREN_UNLOCK_KEY` (`src/server/backup.ts`) |
| `NOREN_ALERTS` | | `off` stops the alert worker on a server that should not send (a second instance, a preview) |

In production the server refuses to start when the origin, the proxy hops or the key are missing or malformed (`src/server/env-check.ts`).

## Layout

| Path | What it holds |
|---|---|
| `src/app/` | Routes: `/` landing, `/make` editor, `/<name>` page, `/discover`, `/studio`, `/s/<name>` share card. Under `api/`: challenge, unlock, paid-links, history, alerts |
| `src/components/` | UI. `pay/` holds the tip, pledge, unlock and refund sheets; `editor/` and `studio/` hold those screens |
| `src/lib/` | Browser-side code: chain reads (`chain.ts`), Adena (`adena.ts`), message builders (`tx.ts`), measured costs (`costs.ts`), the prechecks run before a payment |
| `src/server/` | Server-only code: signed-message proofs, the sealed link store (SQLite), rate limits, the indexer client, history reconciliation, alerts, share-card rendering |

## How a paid link stays private

1. The owner signs a challenge that names the link and the SHA-256 of its URL. The server checks the signature and the hash, then stores the URL sealed with AES-GCM. The chain holds only the price and a hash.
2. A fan pays through the hub; the payment is recorded on chain.
3. The fan signs a fresh challenge naming the page, the link and this site. The server checks the signature and the origin, reads the payment from the chain, and only then returns the URL, to that fan only.

[docs/SECURITY.md](../docs/SECURITY.md) lists every threat and the check that answers it.
