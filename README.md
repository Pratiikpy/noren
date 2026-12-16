<p align="center"><img src="docs/logo.png" alt="Noren" width="160"></p>

# Noren 暖簾

<p align="center"><b>A link page that's truly yours, on gno.land.</b><br>Links, tips, all-or-nothing goals, a wishlist, paid links and a wall of fan wishes, in your own realm, with a 0% fee.</p>

<p align="center"><a href="https://noren-gno.vercel.app">Open the app (mainnet)</a> · <a href="https://noren-testnet.vercel.app">Try it free (testnet)</a> · <a href="https://youtu.be/wfeBqA74tSQ">Demo video (4:48)</a> · <a href="https://gno.land/u/nym-noren001">Noren on gno.land</a> · <a href="https://gno.land/r/nym-noren001/hub/v1">The hub realm</a> · <a href="docs/INTEGRATE.md">Build on Noren</a></p>

A Noren page is a link page that lives on gno.land. Your links, tips, goals and a wall of wishes sit inside your own realm, `gno.land/r/<you>/home`, and show up at `gno.land/u/<you>`. Fans tip or back you through the Noren hub, a public realm. No Noren server is needed to read a page, tip or back a goal, so pages stay up even if this site goes down. Two things do need the Noren server: opening a paid link (its address is kept off chain) and Discord or Telegram alerts.

A *noren* is the fabric curtain hung over a shop door in Japan to show the shop is open. Hanging one here works the same way: anyone passing can see it.

## Why it exists

Creators keep their links on pages someone else owns, and give up a cut of every thank-you: Buy Me a Coffee takes 5%, Patreon 8% plus processing. The page can also disappear. Linktree bought Bento.me in 2023; in December 2025 Bento's users got 57 days' notice, and on 13 February 2026 their profiles were deleted and every bento.me link, printed QR codes included, began opening Linktree's homepage ([source](https://roboin.io/article/2025/12/23/bento-shuts-down-the-end-of-a-simple-profile-link-aggregation-service)).

A Noren page is code its owner controls on gno.land. Noren takes no fee, goal refunds are enforced by the hub's public code, and the page keeps working even if the Noren site does not.

> Status: live on gno.land mainnet (`gnoland-1`), where GNOT is real, under [`nym-noren001`](https://gno.land/u/nym-noren001), with the app at [noren-gno.vercel.app](https://noren-gno.vercel.app). The Onyx testnet copy, where GNOT is free test money, is at [noren-testnet.vercel.app](https://noren-testnet.vercel.app). Every page is readable on gnoweb. See [what works](#what-works).

## See it

**[Demo video (4:48)](https://youtu.be/wfeBqA74tSQ)** walks through every feature: opening a page, tips and the 応援 seal, all-or-nothing goals, wishlists and paid links, the ema wall, Studio, Discover, and why the page is yours.

| A page in the Noren app | The same page on gno.land itself |
|---|---|
| ![A Noren page in the app](docs/evidence/screens/a15-fan-app.webp) | ![The same page on gnoweb](docs/evidence/screens/a15-fan-gnoweb.webp) |

- Live example on gno.land: [onyx.testnets.gno.land/u/nym-noren001](https://onyx.testnets.gno.land/u/nym-noren001)
- More screens, one per user journey: [docs/evidence](docs/evidence/README.md)

```
 fan's wallet (Adena) ── Tip / Pledge / Unlock ──▶ r/nym-noren001/hub/v6 ── GNOT ──▶ owner's wallet
                                                        │  (goal pledges held here until the goal ends)
 owner's wallet ── deploys / edits ──▶ r/<you>/home ────┘  reads its tips, goal, wall and seals from the hub
                                            │
                                            ▼
                                   gno.land/u/<you>  (gnoweb shows the home realm's Render)

 Noren web app: reads all of the above over RPC; keeps only paid-link addresses and alert settings.
```

## Try it in two minutes

1. Install [Adena](https://adena.app) and switch it to the gno.land testnet (Onyx).
2. Get free test GNOT for your address from the [faucet](https://faucet.gno.land).
3. Open [the example page](https://onyx.testnets.gno.land/u/nym-noren001) and press **×1 · 1 GNOT**. gnoweb shows the call; approve it in Adena.
4. Reload the page: you are in its recent supporters.
5. Read it from the chain yourself: `gnokey query vm/qeval -remote https://rpc.onyx.testnets.gno.land:443 -data 'gno.land/r/nym-noren001/hub/v6.IsSupporter("g176nfw8ucuyrv7kpdzjqugx4zvuj8g2f8dwud5d","<your g1 address>")'`.

## What a page can do

- **Your page, your realm.** Pick a name and a curtain, then add a photo, bio and links. One Adena signature deploys `r/<you>/home`, and that realm renders your official `gno.land/u/<you>` page.
- **Tips.** Buy me a matcha, onigiri or ramen, or set any price you like. GNOT goes straight to the owner with a 0% Noren fee. Each fan wears your 応援 (support) seal on their own page.
- **Goals.** Goals are all or nothing. The hub holds the pledges: the owner withdraws when a goal is reached, and each backer takes their pledge back if it is missed or cancelled.
- **Wishlist.** Up to 10 things fans can help with. Tips fill them in order.
- **Paid links.** Sell access to a link. Its URL never touches the chain. Only the wallet that paid can open it, after signing a message that proves who it is.
- **Ema wall and reactions.** Fans hang short wishes (絵馬) and react. The owner can pin or hide wishes, or open the wall to supporters only.
- **Discover, Studio, share cards, alerts.** An opt-in directory read from the chain. A dashboard of who supported you and from where, with CSV export. Link-preview cards. Discord and Telegram pings.

## Realms and packages (Onyx, chain `onyx-1`)

| Path | Kind | Role |
|---|---|---|
| [`gno.land/p/nym-noren001/noren/v3`](https://onyx.testnets.gno.land/p/nym-noren001/noren/v3) | pure package | Types, limits, validation, the five curtains and five layouts, link groups, social links, escaped page and card rendering |
| [`gno.land/p/nym-noren001/page/v4`](https://onyx.testnets.gno.land/p/nym-noren001/page/v4) | pure package | A home realm's content (name, bio, photo, curtain, links, social links, layout): owner-only `Set` and `Publish`, every field checked |
| [`gno.land/r/nym-noren001/hub/v6`](https://onyx.testnets.gno.land/r/nym-noren001/hub/v6) | realm | Everything that touches money or the community: pages, tips, goals and escrow, wishlist, paid-link records, ema wall, reactions, seals, directory, and each page's card for other realms |
| [`gno.land/p/nym-noren001/blocks/v1`](https://onyx.testnets.gno.land/p/nym-noren001/blocks/v1) | pure package | Filters the hub's markdown so a page shows only the blocks its owner chose (goal, wishlist, supporters, seals, reactions, ema wall) |
| `gno.land/r/<you>/home` | realm, one per user | That user's page. Example: [`r/nym-noren001/home`](https://onyx.testnets.gno.land/r/nym-noren001/home), shown at [`/u/nym-noren001`](https://onyx.testnets.gno.land/u/nym-noren001) |
| [`gno.land/r/nym-noren001/perks/v7`](https://onyx.testnets.gno.land/r/nym-noren001/perks/v7) | realm | An example of building on Noren: a supporters-only corner that imports the hub's read API |

Earlier versions (`hub/v0` to `v5`, `noren/v0` to `v2`, `page/v0` to `v3`, `blocks/v0`, `perks/v0` to `v6`) stay on chain, and pages carry their settings forward. Realms named `measure*`, `qa/proxy` and `spike/*` in the same namespace are measurement and test fixtures, not part of the product. Gno realm paths are immutable, so each change ships as a new version ([docs/DECISIONS.md](docs/DECISIONS.md), ADR-15 and ADR-28).

## How Gno is used

- **A realm per user.** Each page is a private `home` realm deployed under the owner's own namespace (`gnomod.toml` with `private = true`). Its `Render()` *is* the page. Owner checks use the crossing frame's `cur.Previous().Address()`. Helpers that take a second `realm` check `rlm.IsCurrent()` first.
- **One audited place for money.** Fans call the hub directly. Every function that takes coins pairs `cur.Previous().IsUserCall()` with an `unsafe.OriginSend()` amount check. Home realms hold no coins and never forward a fan's action.
- **Bounded storage, paid fairly.** Fan records are packed into 64-record chunks: a packed record is about 60 bytes, against about 2 KB for one tree entry per fan (ADR-9). Measured on Onyx (ADR-15): a fan's first tip on a page stores about 620 to 690 bytes, a repeat tip 62 to 89. Every collection has a hard limit, and the ema wall has a shared budget against floods.
- **Readable by other realms.** The hub exposes plain-value reads (`IsSupporter`, `Support`, `SupportedPages`, `GetPage`, and `Card` for any page's card). `perks/v7` builds on them, and [docs/INTEGRATE.md](docs/INTEGRATE.md) shows how to add your own.
- **gnoweb first.** The hub and every home realm render tip, pledge, reaction and wish buttons as gnoweb transaction links that Adena can sign. The web app is a nicer editor and viewer on top, not a gatekeeper. Paid links are the one exception: they open on the Noren site, which holds the sealed address.

## Run it locally

Requirements:

- Go, and the `gno` and `gnodev` binaries built from [gnolang/gno](https://github.com/gnolang/gno) at tag `v1.8.0-rc.1` (the release Onyx runs). Keep that checkout beside this repository as `../gno`, or point `GNO_CHECKOUT` at it.
- `gnomcp` from [gnoverse/gno-mcp](https://github.com/gnoverse/gno-mcp), which the seed and deploy scripts use to sign (set `GNOMCP_BIN` if it is not on your PATH).
- Node 22.16 or newer (24 is what the project is tested on), Python 3.11+ available as `python`, and Bash.
- The [Adena](https://adena.app) extension.

```sh
# Realm checks: fmt, lint, tests, and the audit-pattern harness on every package
python scripts/check.py

# A local chain with every package loaded and a seeded page (RPC 127.0.0.1:26657, gnoweb 127.0.0.1:8899)
scripts/dev-chain.sh

# The web app (copy app/.env.example to app/.env.local first)
cd app && npm install && npm run dev
```

`app/.env.example` points at Onyx. To use the local chain instead, set these in `app/.env.local` and add a custom network with chain id `dev` and that RPC address in Adena:

```sh
NEXT_PUBLIC_CHAIN_ID=dev
NEXT_PUBLIC_RPC_URL=http://127.0.0.1:26657
NEXT_PUBLIC_GNOWEB_URL=http://127.0.0.1:8899
NEXT_PUBLIC_PREVIOUS_HUB_PATHS=gno.land/r/nym-noren001/hub/v5
```

## What is where

| Path | What it holds |
|---|---|
| `gno/` | The realms and packages, each version in its own folder, with tests |
| `app/` | The web app (Next.js): editor, page viewer, Discover, Studio, and the small server for paid links and alerts |
| `scripts/` | `check.py` (fmt, lint, tests, audit harness), `dev-chain.sh`, `deploy.mjs` (deploys through gnomcp), `hostile.mjs` (sends refused calls to a live hub and checks each refusal), `load.mjs` and `wall.mjs` (gas and flood measurements) |
| `docs/` | Decisions (ADRs), architecture, threat model, journeys, test plan, integration guide and evidence screens |
| `prototype/` | The clickable design the app was matched to |
| `spike/` | Early experiments behind the test plan's assumptions. Not part of the product and not covered by `check.py` |

[app/README.md](app/README.md) explains how the app is configured. [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) and [docs/SECURITY.md](docs/SECURITY.md) give the design and the threat model.

## What works

| Feature | State on Onyx |
|---|---|
| Claim a page, editor, curtains, photo link, bio, links | Working, deployed through Adena |
| Tips, seals, recent supporters | Working |
| Goals with escrow, withdraw and refunds | Working |
| Wishlist | Working |
| Paid links | Working |
| Ema wall (supporters-only option), reactions | Working |
| Discover, Studio, share cards | Working |
| Quick edits with a session key | Working |
| Discord alerts | Built and tested against Discord's API shape; delivery to a real channel is not yet shown (it needs a webhook) |
| Telegram alerts | Built; waiting for a bot token |
| Photo upload to IPFS | Built; waiting for a pinning account (a photo link works today) |
| Hosted app on a public URL | Mainnet at [noren-gno.vercel.app](https://noren-gno.vercel.app), testnet at [noren-testnet.vercel.app](https://noren-testnet.vercel.app) (Vercel, each with its own Turso store) |
| Mainnet (`gnoland-1`) | Live: [`r/nym-noren001/hub/v1`](https://gno.land/r/nym-noren001/hub/v1) and five packages, read back from the chain; see [docs/MAINNET.md](docs/MAINNET.md) |
| Link groups and archive, editing a link in place, social logos, five layouts | Working |
| A card of any page that other realms can show (`hub.Card`) | Working (hub v4) |
| Choosing which blocks a page shows (goal, wishlist, supporters, seals, reactions, ema wall) | Working |

## Words used here

- **noren** (暖簾): the curtain over a shop door; here, a page and its colour theme.
- **ema** (絵馬): a wooden wish plaque at a shrine; here, a short public wish on a page's wall.
- **seal** (応援, ōen, "cheering you on"): the stamp a supporter wears on their own page.
- **Koban**: the cat who stands in for a page's photo.

## Roadmap

Monthly releases after the hackathon: hosting and a public URL; a hub version that fixes what the December 2026 audit found at the contract level (refunded pledges no longer count as support, a pledge names its goal, running totals); mainnet once gno.land allows deploys; photo upload.

## Contributing and security

`python scripts/check.py` and `npm test` (in `app/`) must pass. A realm change ships as a new version folder, never as an edit to a deployed one, and gets an entry in [docs/DECISIONS.md](docs/DECISIONS.md). The threat model is [docs/SECURITY.md](docs/SECURITY.md). Please report a vulnerability privately to the maintainers through the repository's security advisories, not in a public issue.

## Credits

See [NOTICE.md](NOTICE.md) for the fonts, icons and libraries Noren uses and their licences.

## Licence

Apache License 2.0. See [LICENSE](LICENSE).
