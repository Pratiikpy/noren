# Noren: architecture

> Status: **v0.3, 2026-12-10**, current packages: `p/noren/v2`, `p/page/v3`, `p/blocks/v1`, `r/hub/v4`, `r/perks/v4` (ADR-31 to ADR-37); earlier sections keep the Phase 0 reasoning (all 21 tests in [TEST-PLAN.md](TEST-PLAN.md) have results). Test references (T-#) point at the evidence. Function signatures are proposals; the code must follow the `gno` skill references and the monorepo source, not this file.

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
| Hub | `/r/` realm | `r/nym-noren001/hub/v4` (versioned, see §6; T-1) | Page settings, supporters, seals, goals and escrow, wishes, ema, reactions, paid-link records, directory | Every money and community action |
| Home realm | `/r/` realm, `private = true`, one per user | `r/<name or address>/home` | Profile slots: name, bio, avatar, links, theme, layout | The user's official `/u/` page |
| Web app | Next.js (ADR-3) | Public URL (not hosted yet) | Nothing durable | Editor, page view, Discover, Studio, landing |
| Unlock service | Next.js server route plus a small store | Same deployment | Encrypted paid-link URLs | Releases a paid link to a payer who proves their address (T-9) |
| Share service | Next.js server route | Same deployment | Nothing | OpenGraph card image plus a redirect to `gno.land/u/<name>` |
| Alert worker | Long-running process | Same server | Opt-in Telegram or Discord targets | Reads hub events from the indexer and sends pings |

## 3. Hub data model (proposed)

Per-page settings live in an `avl.Tree` keyed by the owner's address. **Per-fan records are packed** (ADR-9): each page keeps fixed-size chunks of 64 compact records, because one tree entry per new fan locked 2,090 bytes (0.209 GNOT, paid by the fan) and a packed record 61–63 bytes (≈ 0.006 GNOT) (T-13). The owner pays the first chunk's setup in `OpenPage`. Every collection has a hard bound. Amounts are in `ugnot` as `int64`, and every addition is checked against overflow. Keys use the owner's address string, so a page is identified by its owner and the owner cannot be forged.

| Tree | Key | Value | Bound |
|---|---|---|---|
| `pages` | owner address | `Page{Owner, Name, Listed, Unit{Kind, Label, PriceUgnot}, Thanks, OpenedAt}` | One per address |
| `supports` | `page/fan` | `Support{FirstAt, Count, TotalUgnot, LastMsg}` | One per pair |
| `recent` | page | Ring of the last 50 `{Fan, Amount, Msg, At}` | 50 |
| `sealsByFan` | `fan/page` | `FirstAt` | One per pair (T-20) |
| `goals` | page | `Goal{ID, Title, TargetUgnot, Deadline, State, RaisedUgnot}` | One open goal per page |
| `pledges` | `page/goalID/fan` | `{Ugnot, Refunded}` | One per fan per goal, added up |
| `wishes` | page | List of `{Name, Icon, CostUgnot, RaisedUgnot}` | 10 |
| `ema` | page | List of `{Fan, Text, At, Pinned, Hidden}` | 100, oldest unpinned dropped |
| `reactions` | `page/fan/kind` | `true` | One per fan per kind |
| `reactionCounts` | page | Count per kind (4 kinds) | Fixed |
| `paidLinks` | `page/linkID` | `{Label, PriceUgnot, SecretHash}` (no URL, T-9) | 10 per page |
| `unlocks` | `page/linkID/fan` | `At` | One per pair |
| `directory` | sort keys over listed pages | page | Listed pages only |

**Goal states:** `open` → `succeeded` (raised ≥ target at or before the deadline) → `withdrawn`; or `open` → `failed` (deadline passed below target), after which each backer may `Refund` once. The deadline source (block height or block time) is chosen by T-8.

## 4. Hub functions (proposed)

Owner functions identify the caller only by `cur.Previous().Address()` in the crossing entry point. Every function that takes coins checks `cur.Previous().IsUserCall()` and the `unsafe.OriginSend()` amount, paired and commented (`security.md`, payment guard).

| Function | Caller | Coins | Effect | Event |
|---|---|---|---|---|
| `OpenPage(cur, name, unit, price, thanks)` | Page owner | No | Creates or updates the page record | `PageOpened` |
| `SetListed`, `SetUnit`, `SetThanks` | Owner | No | Updates settings | `PageUpdated` |
| `Tip(cur, page, msg)` | Fan, direct call | Yes, > 0 | Forwards to the owner at once; records support, recent and seal | `Tip` |
| `Pledge(cur, page, msg)` | Fan, direct call | Yes, > 0 | Holds in escrow against the open goal; records support and seal | `Pledge` |
| `SetGoal(cur, title, target, deadline)` | Owner | No | Opens a goal if none is open | `GoalSet` |
| `Withdraw(cur)` | Owner | No | `succeeded` → pays the escrow to the owner | `GoalWithdrawn` |
| `Refund(cur, page, goalID)` | Backer | No | `failed` → returns that backer's pledge (pull) | `Refunded` |
| `SetWishes(cur, list)` | Owner | No | Replaces the wishlist (bounded) | `WishesSet` |
| `HangEma(cur, page, text)` | Fan, direct call | No | Adds a sanitized, bounded wish; rate-limited per fan | `Ema` |
| `PinEma`, `HideEma` | Owner | No | Pins or hides one entry | `EmaModerated` |
| `React(cur, page, kind)` | Fan, direct call | No | One per fan per kind | `React` |
| `SetPaidLink(cur, id, label, price, secretHash)` | Owner | No | Adds or edits a paid link (no URL) | `PaidLinkSet` |
| `Unlock(cur, page, id)` | Fan, direct call | Yes, = price | Forwards to the owner; records the unlock | `Unlock` |

**Non-crossing reads** (for home realms, other projects and the app):

- `PageBlocks(page) string`: the markdown for the tip button, goal, wishlist, supporters, seals, reactions and ema wall, used by the home realm's `Render` (T-3).
- `IsSupporter(page, fan) bool`, `Support(page, fan) (count, totalUgnot, firstAt)`, `SealsOf(fan) string`: the supporter-perks surface other projects import (PRD F25).
- `Render(path)`: the hub's own gnoweb pages (directory, a page's blocks, a fan's seals).

How a wishlist is credited (a tip marked for a wish) is settled in USER-JOURNEYS J5 and tested with the goal (T-8).

## 5. Home realm (generated per user)

- **Source:** the app fills a template with the owner's address as a constant, so ownership never depends on who happened to call `init`.
- **Package:** `private = true` in `gnomod.toml`, with storage in slots: `profile`, `links`, `theme`, `layout`.
- **Functions:**
  - `Set(cur, key, value)` and `Delete(cur, key)`, owner only, with bounded and validated values;
  - `Manifest()` returns per-slot hashes, so the editor knows what to re-push after a redeploy (T-4).
- **`Render(path)`:**
  - the header and links are drawn by `p/.../noren/v2` through `p/.../page/v3`;
  - the money and community blocks come from `hub.PageBlocks(owner)` (T-3);
  - fan actions are transaction links to the hub, so a fan acts straight from `/u/<name>` with no Noren site (PRD F26, T-12).

  A `<gno-form>` can only post to the realm it is rendered in, so it cannot reach the hub. Forms on the home page are therefore used only for owner edits (`render.md`, `<gno-form>`).
- **Claim in one signature:**
  1. register the `nym-` name (T-5);
  2. `addpkg` the home realm;
  3. `hub.OpenPage`.

  Whether Adena puts these three in one transaction is T-21; if not, the flow shows three clearly counted steps.

## 6. Upgrading the hub (T-19)

Realm code cannot change once deployed, so the hub path carries a version: `hub/v0`, `hub/v1`, `hub/v2`, `hub/v3` (ADR-27), `hub/v4` (current, ADR-33).

- **Money is never migrated by code.** Open goals in `v0` settle in `v0`. `v0` keeps `Refund` and `Withdraw` working forever.
- An admin switch in `v0` can stop new goals and new paid links, but it can never move or freeze anyone's coins.
- What carries over between versions, as built: the editor moves a page's settings, wishlist and paid links in the same signature (ADR-28); Studio reads history from every hub; `hub/v4` counts `hub/v3` supporters and seals in `IsSupporter`, `Support` and `SupportedPages` (ADR-33). A page's public supporter count is the current hub's own (ADR-28).
- Home realms import a specific hub version. Moving a home to `v1` is a private redeploy plus slot re-push (ADR-4), done by the editor.
- The admin key: who holds it, and whether it is a multisig, is to be decided before mainnet.

## 7. Off-chain pieces

| Piece | Reads | Writes | If it is down |
|---|---|---|---|
| Web app | RPC (`gno-js-client`), indexer GraphQL | Txs through Adena only | Pages still work on gnoweb; only editing and Studio stop |
| Indexer reads | Hub calls and events by realm path (T-10) | Nothing | Studio and Discover show "catching up"; the chain still holds the truth |
| Unlock service | The hub's `unlocks` tree; a signed challenge from the fan | Releases the URL to the proven payer | Paid links cannot open; payments are not lost and unlock later |
| Share service | The hub and home render | An image | Links still work; previews fall back |
| Alert worker | Indexer events | Telegram or Discord messages | Pings are late or missed; nothing on chain changes |

## 8. Web app routes

| Route | View in the prototype | Data |
|---|---|---|
| `/` | Home (landing) | Live counts from the hub |
| `/<name>` | Page | Home render data plus `hub.PageBlocks` |
| `/make` | Make | Editor state; Adena for publish |
| `/discover` | Discover | The hub directory, plus the indexer for "newest" |
| `/studio` | Studio | The indexer, checked against the chain |
| `/api/og/<name>` | n/a | Share card image |
| `/api/unlock` | n/a | Signed challenge in, URL out |
| `/api/alerts` | n/a | Opt-in subscription (signed by the owner) |

## 9. Deploy and environments

- **gnodev** (local, chain `dev`): every test and every demo reseed. One script deploys the package, the hub and the demo pages (T-18).
- **onyx** (testnet, `onyx-1`): the public build. Same script, with gnomcp or gnokey as the signer.
- **mainnet** (`gnoland-1`): only with the project owner's approval. Plan in Phase 8 (T-16).
