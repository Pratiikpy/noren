# Noren: architecture

> Status: **v0.4, 2026-12-11**, describing what is deployed: `p/noren/v2`, `p/page/v3`, `p/blocks/v1`, `r/hub/v6`, `r/perks/v6` (ADR-31 to ADR-40). Test references (T-#) point at the evidence in [TEST-PLAN.md](TEST-PLAN.md). Where this file and the code differ, the code is right and this file is a bug.

## 1. Principles

1. **The chain is the product.** Every page is readable at `gno.land/u/<name>` with no Noren server running ([DECISIONS.md](DECISIONS.md), ADR-5).
2. **One audited place for money.** All GNOT moves through the hub. Home realms hold no coins and never forward a fan's action (ADR-1).
3. **Fans call the hub directly,** so every fan action counts toward the retention prize.
4. **Strings only** cross between a private home realm and the hub (ADR-4).
5. **Off-chain services are helpers that can be rebuilt.** Each holds only what the chain cannot hold: alert chat IDs and paid-link secrets.

## 2. Components

| Component | Kind | Path (namespace per T-1) | Holds | Role |
|---|---|---|---|---|
| Noren package | `/p/` pure | `p/nym-noren001/noren/v2` (onyx; mainnet name not yet registered) | Nothing (stateless) | Types, validation (URL scheme, lengths, `nym-` format), sanitized rendering, the five curtain templates, the card, perk helpers |
| Hub | `/r/` realm | `r/nym-noren001/hub/v6` (versioned, see §6; T-1) | Page settings, supporters, seals, goals and escrow, wishes, ema, reactions, paid-link records, directory | Every money and community action |
| Home realm | `/r/` realm, `private = true`, one per user | `r/<name or address>/home` | Profile slots: name, bio, avatar, links, theme, layout | The user's official `/u/` page |
| Web app | Next.js (ADR-3) | Public URL (not hosted yet) | Nothing durable | Editor, page view, Discover, Studio, landing |
| Unlock service | Next.js server route plus a small store | Same deployment | Encrypted paid-link URLs | Releases a paid link to a payer who proves their address (T-9) |
| Share service | Next.js server route | Same deployment | Nothing | OpenGraph card image plus a redirect to `gno.land/u/<name>` |
| Alert worker | Long-running process | Same server | Opt-in Telegram or Discord targets | Reads hub events from the indexer and sends pings |

## 3. Hub data model (as built, hub/v6)

Each page is a `*page` in the `pages` B+ tree keyed by the owner's address, so a page is identified by its owner and the owner cannot be forged. Amounts are `ugnot` as `int64`, checked against overflow. **Per-fan records are packed** (ADR-9): instead of one tree entry per fan (2,090 bytes, paid by the fan, T-13), records are lines in bucket strings of at most 64 records, stored in one shared `buckets` tree under a prefix per kind. A bucket that fills spills to the next level, so nobody can block another wallet's record. Every collection has a hard bound.

| Store | Key | Holds | Bound |
|---|---|---|---|
| `pages` tree | owner address | `page`: unit, price, thank-you note, listed, opened at, supporter count, tipped and withdrawn totals, tips toward the wishlist, recent support (packed), current goal, earlier goals still holding pledges, wishes, paid links, reaction counts, wall settings, card | One per address |
| `order` tree | opening number | owner address | Listed pages for the street (Discover) |
| `goals` tree | `owner/00000001` | `goal`: title, target, deadline, state, raised, refunded, backers, largest pledge | One open goal per page; the newest 10 earlier goals that still hold pledges are listed |
| `ema` tree | `e/<page>/<chunk>` | wishes packed 20 to a chunk | Newest 100 plus pinned ones |
| bucket `s/<page>/` | fan | payments, total, first height | One per pair; a refunded pledge comes back out (ADR-38) |
| bucket `f/<fan>/` | page | first height (the seal) | One per pair |
| bucket `q/<page>/<goal>/` | fan | pledge held, payments | One per fan per goal |
| bucket `r/<page>/` | fan | reaction bits | One per pair |
| bucket `u/<page>/<link>/` | fan | unlock height | One per pair |
| bucket `w/<page>/` | fan | last wish height (the cooldown) | One per pair |
| state | | running totals (`Totals`), admin, frozen flag, site and its pending change | Fixed |

Paid links keep a hash of the secret address, never the address (T-9).

**Goal states:** `open` → `succeeded` (raised reaches the target before the deadline) → `withdrawn`; `open` → `failed` (deadline passed below target) or `cancelled` (owner), after which each backer may `Refund` once; `succeeded` and never withdrawn for 30 days → `unclaimed`, refundable too. Deadlines are block heights (T-8).

## 4. Hub functions (as built, hub/v6)

Owner functions identify the caller only by `cur.Previous().Address()` in the crossing entry point. Every payable function checks `cur.Previous().IsUserCall()` with the `unsafe.OriginSend()` amount; every other function refuses coins (`security.md`, payment guard).

| Function | Caller | Coins | Effect | Event |
|---|---|---|---|---|
| `OpenPage(cur, unit, price, thanks, listed)` | Page owner | No | Opens or updates the page's settings; a page that lived on hub/v5 or hub/v4 brings its supporter count, recent support and visible wishes (ADR-40) | `PageOpened`, `PageUpdated` |
| `SetCard(cur, name, bio, avatar, theme, social)` | Owner | No | The card other realms show (`Card`) | `CardSet` |
| `Tip(cur, page, message)` | Fan, direct call | ≥ 0.01 GNOT | Forwards to the owner at once; records support, recent and seal | `Tip` |
| `SetGoal(cur, title, target, blocks)` | Owner | No | Opens a goal when none is open or reached | `GoalSet` |
| `Pledge(cur, page, goalID, message)` | Fan, direct call | ≥ 0.01 GNOT | Holds it for that goal, which must be the open one (ADR-38) | `Pledge` |
| `CancelGoal(cur)` | Owner | No | Open → cancelled; backers refund | `GoalCancelled` |
| `Withdraw(cur)` | Owner | No | Succeeded → pays the goal to the owner | `GoalWithdrawn` |
| `Refund(cur, page, goalID)` | Backer | No | Failed, cancelled or unclaimed → returns that backer's pledge and takes it out of their support | `Refunded` |
| `SetWishes(cur, list)` | Owner | No | Replaces the wishlist (10 items); it fills from tips from then on | `WishesSet` |
| `SetPaidLink(cur, id, label, price, secretHash)`, `RemovePaidLink(cur, id)` | Owner | No | Lists or removes a paid link (10 per page) | `PaidLinkSet`, `PaidLinkRemoved` |
| `Unlock(cur, page, id, secretHash)` | Fan, direct call | = price | Forwards to the owner; records the unlock | `Unlock` |
| `HangEma(cur, page, text)` | Fan, direct call | No | Adds a wish; one per wallet per 10 blocks; visitors who do not support the page share a small budget | `Ema` |
| `PinEma`, `HideEma`, `SetEmaWall` | Owner | No | Moderates the wall | `EmaPinned`, `EmaUnpinned`, `EmaHidden`, `EmaWallSet` |
| `React(cur, page, kind)` | Fan, direct call | No | One of four kinds, once per wallet each | `React` |
| `SetFrozen`, `ProposeAdmin`, `AcceptAdmin`, `ProposeSite`, `ApplySite`, `CancelSite`, `ClearSite` | Admin | No | Stops new goals and paid links in this version; hands over the role in two steps; sets the Noren site with a two-day delay | `Frozen`, `AdminProposed`, `AdminTransferred`, `SiteProposed`, `SiteSet`, `SiteCancelled` |

**Reads** (non-crossing, for home realms, other projects and the app):

- `PageBlocks(page) string` and `SealsOf(fan) string`: the markdown a home realm's `Render` shows (T-3).
- `IsSupporter(page, fan)`, `Support(page, fan)`, `SupportedPages(fan)`, `HasUnlocked(page, id, fan)`, `Card(page)`: the surface other projects import (PRD F25). The first three count hub/v5, hub/v4 and hub/v3 too; `HasUnlocked` and `Card` answer for this hub (the Noren site asks every hub version for unlocks).
- `GetPage`, `GetGoal`, `PledgeOf`, `Ema`, `Street`, `Totals`, `HasPage`, `Site`, `PendingSite`, `Admin`, `PendingAdmin`, `Frozen`, `AddressOf`, `NameOf`: typed reads the app makes with `vm/qeval_json`.
- `Render(path)`: the hub's own gnoweb pages (directory, `page/<address>`, `card/<address>`, `seals/<address>`).

## 5. Home realm (generated per user)

- **Source:** the editor fills the template in `gno/r/home` with the owner's address as a constant, so ownership never depends on who happened to call `init`. The page's logic lives once in `p/nym-noren001/page/v3`; the home realm holds only the content.
- **Package:** `private = true` in `gnomod.toml` (ADR-4), so only the owner can redeploy it, and no other realm can import it. Other realms show the owner's card from the hub (`hub.Card`).
- **Functions (owner only, refusing coins):**
  - `Publish(cur, name, bio, avatar, theme, links, social, layout)` replaces the page; the editor calls it;
  - `Set(cur, key, value)` changes one field, for the gnoweb edit form and quick edits (ADR-35);
  - `SetBlocks(cur, list)` hides hub blocks on this page (`p/nym-noren001/blocks/v1`);
  - `Card()` and the `pg.Fields()` / `hide` state are read by clients with `vm/qeval`.
- **`Render(path)`:** the header and links come from `page/v3`; the money and community blocks from `hub.PageBlocks(owner)` and `hub.SealsOf(owner)`, filtered by `hide` (T-3). Fan actions are transaction links to the hub, so a fan acts straight from `/u/<name>` with no Noren site (PRD F26, T-12). `path == "edit"` shows the owner's edit form. A `<gno-form>` can only post to the realm it is rendered in, so forms on the home page are used only for owner edits.
- **Claim in one signature** (T-21: Adena takes several messages in one transaction): register the `nym-` name when needed (T-5), `addpkg` the home realm, `hub.OpenPage`, `hub.SetCard`. A page already on an earlier hub moves in the same signature (ADR-28).

## 6. Upgrading the hub (T-19)

Realm code cannot change once deployed, so the hub path carries a version: `hub/v0` to `hub/v5`, and `hub/v6` (current, ADR-40).

- **Money is never migrated by code.** A goal settles on the hub where it was pledged; every version keeps `Refund` and `Withdraw` working for its own goals forever.
- The admin's `SetFrozen` stops new goals and new paid links in one version; nothing the admin can call moves or freezes anyone's coins.
- What carries over, as built: the editor moves a page's settings, wishlist and paid links (same ids and hashes, so earlier buyers keep access) in the same signature as the next publish (ADR-28); Studio and alerts read every hub; `hub/v6` counts hub/v5 supporters and seals, which counts hub/v4, which counts hub/v3, in `IsSupporter`, `Support` and `SupportedPages`. Since hub/v6, a page that moves keeps its supporter count (the larger of hub/v5's and hub/v4's, with nobody counted twice afterwards), its newest recent support and its newest visible wishes, pinned ones still pinned; reactions start again (ADR-40).
- Home realms import a specific hub version. Moving a home onto the newest template is a private redeploy of the same path with the owner's content, done by the editor.
- The admin key: who holds it, and whether it is a multisig, is to be decided before mainnet.

## 7. Off-chain pieces

| Piece | Reads | Writes | If it is down |
|---|---|---|---|
| Web app | RPC (`gno-js-client`, `vm/qeval_json` and `vm/qrender`), with timeouts, retries and a hedged second request | Transactions through Adena only | Pages still work on gnoweb; editing and Studio stop |
| Indexer reads | Hub calls and events by realm path (T-10), for Studio history and alerts | Nothing | Studio says it is catching up; the chain still holds the truth |
| Unlock service | `HasUnlocked` on every hub version, and a message the buyer signs | Releases the sealed address to the proven payer | Paid links cannot open; payments are not lost and open later |
| Share service | The hub and the home realm | A 1200×630 card image | Links still work; previews fall back to a generic card |
| Alert worker | Indexer events on every hub | Telegram or Discord messages | Pings are late or missed; nothing on chain changes |

## 8. Web app routes

| Route | Shows | Data |
|---|---|---|
| `/` | Landing | Live totals from every hub (`Totals` plus earlier hubs) |
| `/<name or address>` | A page | The home realm's fields and `hub.GetPage`, the wall, the seals, earlier hubs |
| `/make` | Editor | The wallet's page; publishes through Adena |
| `/discover` | The street | `hub.Street`, then names, cards and goals per page |
| `/studio` | The owner's dashboard | History from the indexer, checked against every hub's totals |
| `/s/<name>` | Share link | Preview card for bots; people go to the page |
| `/<name>/opengraph-image`, `/s/<name>/opengraph-image`, `/opengraph-image` | Card images | The page, or a generic card |
| `POST /api/challenge` | n/a | A one-time message for the owner or buyer to sign |
| `POST /api/paid-links`, `/api/paid-links/status` | n/a | Seals a paid link's address (owner-signed); says whether it can be delivered |
| `POST /api/unlock` | n/a | A signed challenge in, the address out, for a wallet the hub records as a buyer |
| `POST /api/history` | n/a | Studio history for a page |
| `POST /api/alerts` | n/a | Opt-in alert subscription, signed by the owner |
| `/sitemap.xml`, `/robots.txt` | n/a | Named pages on the street |

## 9. Deploy and environments

- **gnodev** (local, chain `dev`): every test and every demo reseed. One script deploys the package, the hub and the demo pages (T-18).
- **onyx** (testnet, `onyx-1`): the public build. Same script, with gnomcp or gnokey as the signer.
- **mainnet** (`gnoland-1`): only with the project owner's approval. Plan in Phase 8 (T-16).

### Before mainnet

Each of these is open until done; none is needed on onyx.

1. **A fresh hub without earlier hubs.** The onyx hubs chain to their predecessors (hub/v6 asks hub/v5, v4 and v3, ADR-41) and carry pages between them. The mainnet hub is built with none of that: no imports of testnet hubs, no carry, `NEXT_PUBLIC_PREVIOUS_HUB_PATHS` set empty.
2. **The admin key.** The hub's admin can freeze new goals and paid links and set the Noren site address (timelocked). Who holds it on mainnet, and whether it is a multisig or a DAO, is the owner's decision (HUMAN.md).
3. **App settings:** chain id `gnoland-1`, the mainnet RPC (a second provider in `NEXT_PUBLIC_RPC_URLS` if one is available), the mainnet gnoweb; the faucet links and testnet notices disappear on their own (`isTestnet`).
4. **The site address** proposed on the mainnet hub (`ProposeSite`, then `ApplySite` two days later), so gnoweb's paid-link buttons lead to the site.
5. **The server:** `NOREN_UNLOCK_KEY` and the paid-link and alert store backed up off the server (paid-link addresses exist only there; FEAT-3).
6. **Costs measured again on mainnet** before the editor shows them: gas and storage per call (costs.ts), the name price (read live from `r/sys/namereg`), the gas price (read live).
