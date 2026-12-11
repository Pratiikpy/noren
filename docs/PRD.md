# Noren (暖簾): Product Requirements Document

> Name: Noren (暖簾), the fabric curtain hung at a Japanese shop entrance, carrying its name and crest. It means "this is me, and I am open". Does not start with "Gno" (hackathon rule).
> Status: v0.3, 2026-12-11. The v0 scope (F1–F15, F17, F18, F20–F26) was fixed by the project owner on 2026-12-09; every later change is a decision in [DECISIONS.md](DECISIONS.md). This version describes the product as built on onyx (hub/v5); the feature IDs are unchanged. How each part is built is in [ARCHITECTURE.md](ARCHITECTURE.md), and the evidence for the Phase 0 questions in [VALIDATION.md](VALIDATION.md) and [TEST-PLAN.md](TEST-PLAN.md).

## 1. One line

**Your official gno.land profile, filled in two minutes with no code: links, tips, goals, a wishlist and a wall of wishes, living in your own namespace where nobody can shut it down, reprice it or take a cut.**

## 2. Problem

**For people (creators, builders, community members)**
- Link-in-bio tools rent you a page (Linktree says "Join 70M+ people" on [linktr.ee](https://linktr.ee), read 2026-12-11). The company sets the prices and the fees, and the page lasts as long as the company does.
- Getting paid takes a separate tool (PayPal, Stripe, Ko-fi), each with fees and its own account.

**For gno.land**
- Every user already has an official profile page, `gno.land/u/<name>`. gnoweb renders the user's `r/<name>/home` realm there ([`gno.land/pkg/gnoweb/handler_http.go`](https://github.com/gnolang/gno/blob/master/gno.land/pkg/gnoweb/handler_http.go), the user-page handler). That page is empty unless the user writes and deploys Gno code, so almost nobody has one.
- The same handler carries `// TODO: get a display name from r/profile`: the team expects a profile layer that does not exist yet.
- Mainnet has 3,262,481 genesis accounts (gno.land blog, 16 Sep 2026), but we counted only about 86 distinct callers in the last ~10k transactions (mainnet indexer, 8 Dec 2026). People hold GNOT and have nothing personal to do with it.

## 3. Users

| Persona | Need | First action |
|---|---|---|
| **Creator / builder** (primary) | One link for everything; get tipped or paid; look credible | Create a page, add links, share `gno.land/u/<name>` |
| **Supporter / visitor** | Back someone, leave a message, show they were there | Tip, hang a wish on the ema wall, react |
| **Airdrop holder, new to Gno** | A reason to use their account | Claim a page in two minutes |
| **Other gno.land projects** | Show who their users are, reward supporters | Import the hub and show `hub.Card(page)` or check `hub.IsSupporter` |

## 4. Goals and how we are judged

| Hackathon criterion | Weight | How Noren scores |
|---|---|---|
| Technical quality | 40% | Per-user realms generated from a template; shared `p/` packages for the page and its blocks; a hub for the street, seals and goal escrow; payment guards per the security guide; `gno test` on every package; audit-pattern-harness clean |
| User appeal | 20% | Understood in 5 seconds; a two-minute setup; a page you are proud to share |
| Creativity | 20% | The only product that fills gno.land's **own** user pages; your page lives in **your** namespace |
| Docs and demo | 20% | Demo: empty `gno.land/u/<name>` → full page → a friend tips → the seal appears → Telegram ping |

| Retention-prize metric (month 3 / 6) | How Noren drives it |
|---|---|
| 50 / 100 unique addresses | Each page owner and each tipper or guest is a distinct address |
| 500 / 1,500 txs **directly** calling our realms | Tips, pledges, wishes, reactions and unlocks all go to the hub, so they count without doubt (VALIDATION R5); edits go to the owner's home realm |
| 20 / 50 monthly active addresses | Tip and wish alerts bring owners back; visitors come from shared links |
| At least one other project imports us | Every generated home realm imports `p/nym-noren001/page/v3`, `blocks/v1` and the hub. Other projects can show a Noren card and reward supporters (worked example: `r/nym-noren001/perks/v5`) |
| Monthly releases | Template and card versions (`/v0`, `/v1`), new blocks |

## 5. Scope

### 5.1 Page owner features
| ID | Feature | Acceptance criteria |
|---|---|---|
| F1 | **Claim a page** | From the web editor: connect Adena → choose a template → fill name, bio, links → one signature deploys `r/<you>/home` → `gno.land/u/<you>` shows the page. The name is a free `nym-<5–13 letters><3 digits>` registered through `r/sys/namereg/v0` in the same flow (format and taken-name errors shown), or the wallet address. The cost is shown before signing: about 1.6 GNOT of network fee and storage deposit with a new name, about 1.3 GNOT with a name the wallet owns (ADR-19), and the editor's upper bound from `app/src/lib/costs.ts` includes room for the storage index to grow (ADR-39). A rejected signature or failed tx leaves nothing half-done (T-5, T-6) |
| F2 | **Links** | Add, edit, remove, reorder, group into collections, archive. Only `http(s)` URLs; each label sanitized; bounded count and length |
| F3 | **Profile header** | Display name, bio, avatar (IPFS, GitHub or SVG data URI only: gnoweb blocks other image hosts, per `render.md` `ext_imgvalidator`), social icons |
| F4 | **Draft then publish** | Edits happen off-chain in the editor with a live preview; "Publish" writes them in **one** transaction |
| F5 | **Session key editing** | Optional: approve once (`allow-paths` limited to the user's home realm, an expiry, and a 0.5 GNOT per day spend limit that can only pay network fees, ADR-10), then publish without wallet pop-ups. Proven on onyx (T-7) |
| F6 | **Templates and themes** | At least 5 templates built from gnoweb blocks (columns, frames, icons, SVG header). Changing the theme is one field |
| F7 | **Setup checklist** | "2 of 6 done" in the editor until the page is complete |

### 5.2 Visitor features
| ID | Feature | Acceptance criteria |
|---|---|---|
| F8 | **Tip** | A "Tip" button, a TxLink with the amount prefilled, sent to the hub with `-send`. The hub checks `cur.Previous().IsUserCall()` plus the `OriginSend` amount, forwards to the owner's address, records a message, and emits an event |
| F9 | **Supporter seal (応援)** | Every fan who tips, pledges or unlocks gets a non-transferable supporter record for that page, shown as a seal on the fan's own page and in the owner's recent support. A pledge taken back no longer counts (ADR-38) |
| F10 | **Ema wall (絵馬)** | Hang a short wish (sanitized, bounded, one per wallet every 10 blocks; visitors who do not support the page share a small budget); the owner pins or hides wishes and can close the wall to non-supporters |
| F11 | **Reactions** | Four kinds per page, once per wallet each, counted on the hub. Built in the hub because `p/moul/reactions` is not deployed on onyx (VALIDATION R7) |
| F12 | **Goal with refunds** | The owner sets a goal amount and a deadline (block height). Pledges are held in the hub's escrow, each naming its goal. Goal met → the owner withdraws; missed, cancelled or never withdrawn → each backer takes their pledge back, also from earlier goals after a new one opens (ADR-38). All-or-nothing, as on Kickstarter |
| F13 | **Paid link** | A link revealed only to addresses that paid X. Chain state is public, so only a hash is on chain; the Noren site keeps the address sealed and releases it to a wallet that the hub records as a buyer and that signs a one-time message (T-9) |

### 5.3 Network features
| ID | Feature | Acceptance criteria |
|---|---|---|
| F14 | **Directory (the street)** | An opt-in list in the hub, shown on Discover: newest, most supported, goals near their target, search by name |
| F15 | **Card** | A compact markdown card of any page that another realm can show. Built as `hub.Card(page)` on the hub (ADR-33), because home realms are private and cannot be imported |
| F16 | **On-chain life block** | An auto section: packages and realms the user published (from gnoweb contributions or `vm/qpaths`), seals held, pages supported |
| F17 | **Alerts** | The hub emits events (`Tip`, `Pledge`, `Ema`, `Unlock` and more, ARCHITECTURE §4). An off-chain worker reads the tx-indexer and messages the owner on Telegram or Discord (opt-in) |
| F20 | **Wishlist** | Small named items with a cost and progress, showing what support buys. Bounded count |
| F21 | **Tip units and thank-you note** | The owner picks what fans buy (matcha, onigiri, dango, ramen, coffee) and its GNOT price; fans pick ×1, ×3, ×5 or any amount and see the exact total before signing; the owner's thank-you note shows after payment |
| F22 | **Studio** | Owner dashboard: supporters, last 30 days, all-time, goal progress, where money came from (tips, goal, paid links), recent activity, CSV export, alert settings, the session key's scope. Read from the indexer and checked against the chain |
| F23 | **Landing and templates gallery** | The public site with the five curtains, a try-it preview, how it works, pricing (network costs only, 0% Noren fee) and FAQ |
| F24 | **Claim after tipping** | After a tip, a fan without a page sees "Your seal is waiting. Open your own page to show it" and goes straight into the claim flow with their address prefilled. The seal shows the moment their page is live (T-20). This is the growth loop: every fan is a future page owner |
| F25 | **Supporter perks for other projects** | The hub exports read functions (`IsSupporter`, `Support`, `SupportedPages`, `SealsOf`, `HasUnlocked`, `Card`) that any realm can import to give supporters a perk. Documented in INTEGRATE.md with an example realm, `r/nym-noren001/perks/v5`. Drives the "another project imports us" retention criterion |
| F26 | **Tip from gno.land itself** | A page's tip, pledge, wish and reaction links on `gno.land/u/<name>` are transaction links to the hub with the amount filled in (T-12), so fans act with no Noren site. `<gno-form>` cannot be used for this: it only posts to the realm being rendered |
| F18 | **Share card** | A share URL on our domain serves an OpenGraph image of the user's card, because gnoweb's preview is the generic gno.land logo (seen on `gno.land/r/moul/home`) and then redirects to `gno.land/u/<you>` |
| F19 | **Profile layer** | Expose display name and avatar in a profile record that gnoweb's TODO could read. Propose it upstream |

### 5.4 Non-goals
- Private data: emails and phone numbers. All chain state is public, so forms collect only public messages.
- Page-view analytics on chain: views are not transactions. Only on-chain actions are counted.
- Our own coin or token. Payments use native GNOT.
- Scheduling and AI post tools (Linktree's growth add-ons).

## 6. Main user flows

1. **Claim:** share link or homepage → "Make my page" → connect Adena → template → name, bio, 3 links → preview → Publish (one signature) → "Your page is live at gno.land/u/you" + Copy / QR / Share.
2. **Tip:** friend opens the page → "Tip 5 GNOT" → Adena confirms → thank-you note and the seal → owner gets a Telegram ping.
3. **Edit:** editor → change → live preview → Publish (no pop-up when a session key is active).
4. **Goal:** owner sets "100 GNOT in 30 days" → backers pledge → progress bar on the page → success: owner withdraws; missed or cancelled: backers press "Take my pledge back".

## 7. Architecture (as built; details in ARCHITECTURE.md)

| Component | Kind | Role |
|---|---|---|
| `p/nym-noren001/noren/v2` | pure package | Types, validation (URL scheme, lengths, names), sanitized markdown, curtains, the card |
| `p/nym-noren001/page/v3`, `p/nym-noren001/blocks/v1` | pure packages | A page's logic, stored once for every page; which hub blocks a page hides |
| `r/<user>/home` | user realm, generated, `private = true` | The user's own content, owner-only setters, `Render` with the hub's blocks. Exchanges only strings with the hub |
| `r/nym-noren001/hub/v5` | hub realm | The street, tips (forwarded at once), seals, goal escrow, wishlist, paid-link records, reactions, the ema wall, events. One audited place for money |
| Web app | Next.js, Adena, gno-js-client | Editor, page view, Discover, Studio, landing; the unlock, share and alert services |

**Security requirements** (from `gno-security-guide.md` and `effective-gno.md`):
- Payments: `cur.Previous().IsUserCall()` + an `OriginSend` amount check, paired and commented. Never `IsUser()`.
- Caller identity only from `cur.Previous()`. No `chain/runtime/unsafe` next to `cur realm`.
- `Render(path)` input is attacker-controlled. Sanitize all user text with `gno.land/p/nt/markdown/sanitize/v0`. Wrap foreign content in `<gno-foreign>`.
- No exported getter returns pointers into state. All collections are bounded, and anything that grows lives in a tree.
- Use `banker.GetCoin`, never `GetCoins` on user-supplied addresses.
- The escrow has explicit states (open, succeeded, failed, cancelled, unclaimed, withdrawn) and pull-based refunds.
- Run `misc/audit-pattern-harness` and the `gno-audit` skill on every realm before testnet.

## 8. Success metrics (measured, not assumed)
- Pages live on testnet and on mainnet; unique tippers and guests; transactions to the hub per month; imports of the card package by other realms; percentage of claim flows finished (from editor logs).

## 8b. First users (go-to-market for the retention prize)
- Start with gno.land's own builders: the hackathon's 600+ registered hackers and the Discord community already hold testnet GNOT, have profiles to fill, and are the most likely first tippers.
- Offer the card and the supporter-perks check (F25) to other hackathon projects; one import meets the adoption criterion.
- Team-funded wallets never count, so every demo and test wallet is excluded from the usage numbers we report.
- Post at least two public updates a month (the project owner's channels).

## 9. Risks and open checks (answered in VALIDATION.md)

| # | Question | Answer |
|---|---|---|
| R1 | Can Adena sign `MsgAddPackage` from a web page? | Yes, live with Adena 1.23.1 from the Chrome Web Store |
| R2 | Cost of deploying a small home realm | 0.2071 GNOT on onyx for the spike; a full claim is about 1.3–1.6 GNOT (F1) |
| R3 | Are mainnet GNOT transfers locked? | Not restricted (`restricted_denoms` is empty on mainnet and onyx, 2026-12-08); most genesis balances vest over time |
| R4 | Does Adena support session keys? | Yes; quick edits run on them (F5, ADR-35) |
| R5 | Do calls to user-owned home realms count for retention? | Decided from the rules: every fan action goes to the hub, so it counts either way |
| R6 | Does gnoweb render `r/<address>/home` for users without a name? | Yes, live on onyx |
| R7 | Reuse of moul's reactions package | Not deployed on onyx; reactions are built into the hub |
| R8 | Would judges see it as "a Linktree clone"? | Open. The demo opens on an empty official `/u/` page that Noren fills, which only gno.land has |

## 10. Competition (the hackathon field, reviewed 2026-12-08)
- No link-in-bio or profile-page entry.
- Nearby entries: Handlebar (GitHub ↔ address link: integrate, not compete), OnTab and Mandate (subscriptions), TipBoard, KudosLeague (tipping boards).
- moul's `r/moul/x/daily/linktree/v1`: three functions (`SetBio`, `AddLink`, `RemoveLink`), no profiles on mainnet when we looked (2026-12-08). A coding demo, not a product.

## 11. Release plan
- **v0 (hackathon):** F1–F15, F17, F18, F20–F26 on onyx, with README and demo video.
- **v1 (month 1 after):** mainnet, F16, F19 upstream proposal (F13 shipped in v0).
- **Monthly:** new templates and blocks, card versions, integrations requested by projects.
