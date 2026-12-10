# Noren 暖簾

A Noren page is a link page that lives on gno.land. Your links, tips, goals and a wall of wishes sit inside your own realm, `gno.land/r/<you>/home`, and show up at `gno.land/u/<you>`. Fans tip or back you straight from that page, through the Noren hub. No Noren server is needed to read a page, so pages stay up even if this site goes down.

A *noren* is the fabric curtain hung over a shop door in Japan to show the shop is open. Hanging one here works the same way: anyone passing can see it.

> Status: running on the gno.land testnet (Onyx). The hosted app is waiting on a domain; every page is already readable on gnoweb. See [what works](#what-works).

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
| [`gno.land/p/nym-noren001/noren/v2`](https://onyx.testnets.gno.land/p/nym-noren001/noren/v2) | pure package | Types, limits, validation, the five curtains and five layouts, link groups, social links, escaped page and card rendering |
| [`gno.land/p/nym-noren001/page/v3`](https://onyx.testnets.gno.land/p/nym-noren001/page/v3) | pure package | A home realm's content (name, bio, photo, curtain, links, social links, layout): owner-only `Set` and `Publish`, every field checked |
| [`gno.land/r/nym-noren001/hub/v4`](https://onyx.testnets.gno.land/r/nym-noren001/hub/v4) | realm | Everything that touches money or the community: pages, tips, goals and escrow, wishlist, paid-link records, ema wall, reactions, seals, directory, and each page's card for other realms |
| `gno.land/r/<you>/home` | realm, one per user | That user's page. Example: [`r/nym-noren001/home`](https://onyx.testnets.gno.land/r/nym-noren001/home), shown at [`/u/nym-noren001`](https://onyx.testnets.gno.land/u/nym-noren001) |
| [`gno.land/r/nym-noren001/perks/v4`](https://onyx.testnets.gno.land/r/nym-noren001/perks/v4) | realm | An example of building on Noren: a supporters-only corner that imports the hub's read API |

Earlier versions (`hub/v2` and `v3`, `noren/v0` and `v1`, `page/v0` to `v2`, `perks/v0` to `v3`) stay on chain, and pages carry their settings forward. Gno realm paths are immutable, so each change ships as a new version ([docs/DECISIONS.md](docs/DECISIONS.md), ADR-15 and ADR-28).

## How Gno is used

- **A realm per user.** Each page is a private `home` realm deployed under the owner's own namespace (`gnomod.toml` with `private = true`). Its `Render()` *is* the page. Owner checks use the crossing frame's `cur.Previous().Address()`. Helpers that take a second `realm` check `rlm.IsCurrent()` first.
- **One audited place for money.** Fans call the hub directly. Every function that takes coins pairs `cur.Previous().IsUserCall()` with an `unsafe.OriginSend()` amount check. Home realms hold no coins and never forward a fan's action.
- **Bounded storage, paid fairly.** Per-fan records are packed into fixed-size chunks, so a fan's record costs about 60 bytes instead of about 2 KB (measured: a first tip stores 627–1,105 bytes with the page's own records, a later tip 62–89). Every collection has a hard limit, and the ema wall has a shared budget against floods.
- **Readable by other realms.** The hub exposes plain-value reads (`IsSupporter`, `Support`, `SupportedPages`, `GetPage`, and `Card` for any page's card). `perks/v4` builds on them, and [docs/INTEGRATE.md](docs/INTEGRATE.md) shows how to add your own.
- **gnoweb first.** The hub and every home realm render tip, pledge and unlock buttons as gnoweb links that Adena can sign. The web app is a nicer editor and viewer on top, not a gatekeeper.

## Run it locally

Requirements: Go (to build `gno`, `gnokey` and `gnodev` from [gnolang/gno](https://github.com/gnolang/gno)), Node 22+, Python 3.11+, and the [Adena](https://adena.app) extension.

```sh
# Realm checks: fmt, lint, tests, and the audit-pattern harness on every package
python scripts/check.py

# A local chain with every package loaded and a seeded page
scripts/dev-chain.sh

# The web app (copy app/.env.example to app/.env.local first)
cd app && npm install && npm run dev
```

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
| Discord alerts | Built and tested against Discord's API shape; delivery to a real channel not yet shown (needs a webhook, H-10) |
| Telegram alerts | Built; waiting for a bot token |
| Photo upload to IPFS | Built; waiting for a pinning account (a photo link works today) |
| Hosted app on a public URL | Waiting for a domain; gnoweb pages work now |
| Link groups and archive, editing a link in place, social logos, five layouts | Working |
| A card of any page that other realms can show (`hub.Card`) | Working (hub v4) |
| Choosing which blocks a page shows (goal, wishlist, supporters, seals, reactions, ema wall) | Working |

## Licence

Not yet chosen.
