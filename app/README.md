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

## Configuration

Every variable is described in [.env.example](.env.example). The ones that matter:

| Variable | Default | Meaning |
|---|---|---|
| `NEXT_PUBLIC_CHAIN_ID`, `NEXT_PUBLIC_RPC_URL`, `NEXT_PUBLIC_GNOWEB_URL` | Onyx | The chain the app reads and asks Adena to sign on |
| `NEXT_PUBLIC_HUB_PATH` | `gno.land/r/nym-noren001/hub/v4` | The current hub |
| `NEXT_PUBLIC_PREVIOUS_HUB_PATHS` | `hub/v3,hub/v2` | Earlier hubs whose pages, unlocks and history are carried forward. Set it empty on a fresh chain |
| `NEXT_PUBLIC_SITE_URL` | | The public origin, used in share links |
| `INDEXER_URL` | Onyx indexer | Studio history and alerts. Figures are checked against the chain before they are shown as final |
| `NOREN_UNLOCK_KEY` | | 32 random bytes in base64. Seals paid-link URLs and Discord webhooks. Without it, paid links and alerts are off |
| `NOREN_SITE_ORIGIN` | | The site's https origin. It is signed into every owner and buyer proof. Required in production |
| `NOREN_TRUSTED_PROXY_HOPS` | `0` | Reverse proxies in front of the app, for per-client rate limits. Required (usually `1`) in production |
| `NOREN_TELEGRAM_BOT_TOKEN` | | Turns on Telegram alerts |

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
