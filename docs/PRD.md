# Noren (暖簾): Product Requirements Document

> Name: Noren (暖簾), the fabric curtain hung at a Japanese shop entrance, carrying its name and crest. It means "this is me, and I am open". Does not start with "Gno" (hackathon rule).
> Status: v0.2, 2026-12-09, v0 scope locked by the owner on 2026-12-09 (F1–F15, F17, F18, F20–F26). Later changes are recorded as decisions in DECISIONS.md. Items marked **NOT VERIFIED** must be proven before the build depends on them.

## 1. One line

**Your official gno.land profile, filled in two minutes with no code: links, tips, badges and a guestbook, living in your own namespace where nobody can shut it down, reprice it or take a cut.**

## 2. Problem

**For people (creators, builders, community members)**
- Link-in-bio tools (Linktree, 70M+ users per its own homepage) rent you a page. They can change prices or add fees. Linktree's tip feature is "0% fee for a limited time", per the review video in `research/FEATURES.md`. They can also shut down: Koji was acquired by Linktree and closed, and a creator had to reprint his business cards.
- Getting paid takes a separate tool (PayPal, Stripe, Ko-fi), each with fees and its own account.

**For gno.land**
- Every user already has an official profile page, `gno.land/u/<name>`. gnoweb renders the user's `r/<name>/home` realm there (`gno.land/pkg/gnoweb/handler_http.go`, the user-page handler). Today that page is empty unless the user writes and deploys Gno code, so almost nobody has one.
- gnoweb carries `// TODO: get a display name from r/profile` in the same handler: the team expects a profile layer that does not exist yet.
- Mainnet has 3,262,481 genesis accounts (gno.land blog, 16 Sep 2026), but only about 86 distinct callers in the last ~10k transactions (mainnet indexer, 8 Dec 2026). People hold GNOT and have nothing personal to do with it.

## 3. Users

| Persona | Need | First action |
|---|---|---|
| **Creator / builder** (primary) | One link for everything; get tipped or paid; look credible | Create a page, add links, share `gno.land/u/<name>` |
| **Supporter / visitor** | Back someone, leave a message, show they were there | Tip, sign the guestbook, react |
| **Airdrop holder, new to Gno** | A reason to use their account | Claim a page in two minutes |
| **Other gno.land projects** | Show who their users are | Import the card package and render a user's card |

## 4. Goals and how we are judged

| Hackathon criterion | Weight | How Noren scores |
|---|---|---|
| Technical quality | 40% | Per-user realms generated from a template; a shared `p/` package; a hub for directory, badges and escrow; payment guards per the security guide; full `gno test` coverage; audit-pattern-harness clean |
| User appeal | 20% | Understood in 5 seconds; a two-minute setup; a page you are proud to share |
| Creativity | 20% | The only product that fills gno.land's **own** user pages; your page lives in **your** namespace |
| Docs and demo | 20% | Demo: empty `gno.land/u/<name>` → full page → a friend tips → badge appears → Telegram ping |

| Retention-prize metric (month 3 / 6) | How Noren drives it |
|---|---|
| 50 / 100 unique addresses | Each page owner and each tipper or guest is a distinct address |
| 500 / 1,500 txs **directly** calling our realms | Tips, guestbook entries, reactions and edits go to the hub or the user's home realm. **NOT VERIFIED** whether calls to user-owned home realms count as "the project's realms". Keep tips and guestbook in the hub so they count without doubt |
| 20 / 50 monthly active addresses | Tip alerts and guestbook pings bring owners back; visitors come from shared links |
| At least one other project imports us | Every generated home realm imports `p/.../noren`. Other projects can render a Noren card |
| Monthly releases | Template and card versions (`/v0`, `/v1`), new blocks |

## 5. Scope

### 5.1 Page owner features
| ID | Feature | Acceptance criteria |
|---|---|---|
| F1 | **Claim a page** | From the web editor: connect Adena → choose a template → fill name, bio, links → one signature deploys `r/<you>/home` → `gno.land/u/<you>` shows the page. The name is a free `nym-<5–13 letters><3 digits>` registered through `r/sys/namereg/v0` in the same flow (format and taken-name errors shown), or the wallet address. The cost (about 1.6 GNOT of network fee and storage deposit with a new name, about 1.3 GNOT with a name the wallet owns (hub v4, ADR-33); the editor shows the upper bound from `app/src/lib/costs.ts`, ADR-19) is shown before signing; a rejected signature or failed tx leaves nothing half-done (T-5, T-6) |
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
| F9 | **Supporter badge** | Every tipper gets a non-transferable supporter record for that page, shown on the tipper's own page ("Supports @x") and on the owner's ("Supported by…") |
| F10 | **Guestbook** | Sign with a short message (sanitized, bounded, rate-limited per address); the owner can hide entries |
| F11 | **Reactions** | Import `gno.land/p/moul/reactions` or the equivalent realm, per page. **NOT VERIFIED:** its API and terms of reuse |
| F12 | **Goal with refunds** | The owner sets a goal amount and a deadline (block height). Pledges are held in the hub's escrow. Goal met → the owner withdraws; missed → each backer reclaims their pledge. All-or-nothing, as on Kickstarter |
| F13 | **Paid link** | A link revealed only to addresses that paid X. Chain state is public, so the URL is never stored on chain in plain text; the unlock design is decided by T-9 |

### 5.3 Network features
| ID | Feature | Acceptance criteria |
|---|---|---|
| F14 | **Directory** | An opt-in list in the hub: newest, most supported, search by name |
| F15 | **Card** | A compact markdown card of any page that another realm can show. Built as `hub.Card(page)` on the hub (ADR-33), because home realms are private and cannot be imported |
| F16 | **On-chain life block** | An auto section: packages and realms the user published (from gnoweb contributions or `vm/qpaths`), badges held, pages supported |
| F17 | **Alerts** | The hub emits events (`Tip`, `Guestbook`, `Pledge`). An off-chain bot reads the tx-indexer and DMs the owner on Telegram or Discord (opt-in) |
| F20 | **Wishlist** | Small named items with a cost and progress, showing what support buys. Bounded count |
| F21 | **Tip units and thank-you note** | The owner picks what fans buy (matcha, onigiri, dango, ramen, coffee) and its GNOT price; fans pick ×1, ×3, ×5 or any amount and see the exact total before signing; the owner's thank-you note shows after payment |
| F22 | **Studio** | Owner dashboard: supporters, last 30 days, all-time, goal progress, where money came from (tips, goal, paid links), recent activity, CSV export, alert settings, the session key's scope. Read from the indexer and checked against the chain |
| F23 | **Landing and templates gallery** | The public site with the five curtains, a try-it preview, how it works, pricing (network costs only, 0% Noren fee) and FAQ |
| F24 | **Claim after tipping** | After a tip, a fan without a page sees "Your seal is waiting. Open your own page to show it" and goes straight into the claim flow with their address prefilled. The seal shows the moment their page is live (T-20). This is the growth loop: every fan is a future page owner |
| F25 | **Supporter perks for other projects** | The hub exports read functions (`IsSupporter`, `Support`, `SealsOf`) that any realm can import to give supporters a perk. Documented with an example realm. Drives the "another project imports us" retention criterion and Noren's creativity score |
| F26 | **Tip from gno.land itself** | A page's tip, wish and reaction links on `gno.land/u/<name>` are transaction links to the hub, so fans act with no Noren site. `<gno-form>` cannot be used for this: it only posts to the realm being rendered (`render.md`). Whether the link can carry the GNOT amount is T-12 |
| F18 | **Share card** | A share URL on our domain serves an OpenGraph image of the user's card, because gnoweb's preview is the generic gno.land logo (seen on `gno.land/r/moul/home`) and then redirects to `gno.land/u/<you>` |
| F19 | **Profile layer** | Expose display name and avatar in a profile record that gnoweb's TODO could read. Propose it upstream |

### 5.4 Non-goals
- Private data: emails and phone numbers. All chain state is public, so forms collect only public messages.
- Page-view analytics on chain: views are not transactions. Only on-chain actions are counted.
- Our own coin or token. Payments use native GNOT.
- Scheduling and AI post tools (Linktree's growth add-ons).

## 6. Main user flows

1. **Claim:** share link or homepage → "Make my page" → connect Adena → template → name, bio, 3 links → preview → Publish (one signature) → "Your page is live at gno.land/u/you" + Copy / QR / Share.
2. **Tip:** friend opens the page → "Tip 5 GNOT" → Adena confirms → thank-you state: "You now support @you" + a share button → owner gets a Telegram ping.
3. **Edit:** editor → change → live preview → Publish (no pop-up when a session key is active).
4. **Goal:** owner sets "100 GNOT by block N" → backers pledge → progress bar on the page → success: owner withdraws; failure: backers press "Reclaim".

## 7. Architecture (proposed; every Gno detail to be checked against the source before coding)

| Component | Kind | Role |
|---|---|---|
| `p/<ns>/noren/v2` | pure package | Profile and link types for rendering, validation (URL scheme, lengths), sanitized markdown rendering, templates, the card |
| `r/<user>/home` | user realm, generated, `private = true` | Holds **the user's own** profile as slots (moul's `r/moul/home` pattern: content and layout are avl entries; editing is a tx, not a redeploy). Owner-only crossing setters (`cur.Previous().Address() == owner`, captured in `init`). Exchanges **only strings** with the hub (private realms panic if their objects cross). New templates ship by redeploy + slot re-push, which was proven on onyx (see `VALIDATION.md`) |
| `r/<ns>/hub/v4` | hub realm | Directory, tips (forwarding), supporter records, guestbook, goal escrow, events. One audited place for money |
| Web editor | off-chain (TypeScript, Adena SDK / gno-js) | Templates, live preview, draft→publish, deploy of the home realm, session keys |
| Alert bot | off-chain (Go or TS) | Reads tx-indexer GraphQL for hub events → Telegram / Discord |
| Share service | off-chain | OG image + redirect |

**Security requirements** (from `gno-security-guide.md` and `effective-gno.md`):
- Payments: `cur.Previous().IsUserCall()` + an `OriginSend` amount check, paired and commented. Never `IsUser()`.
- Caller identity only from `cur.Previous()`. No `chain/runtime/unsafe` next to `cur realm`.
- `Render(path)` input is attacker-controlled. Sanitize all user text with `gno.land/p/nt/markdown/sanitize/v0`. Wrap foreign content in `<gno-foreign>`.
- No exported getter returns pointers into state. All collections are bounded. `avl.Tree` for anything that grows.
- Use `banker.GetCoin`, never `GetCoins` on user-supplied addresses.
- The escrow has explicit states (open, succeeded, failed) and pull-based refunds.
- Run `misc/audit-pattern-harness` and the `gno-audit` skill on every realm before testnet.

## 8. Success metrics (measured, not assumed)
- Pages live on testnet and on mainnet; unique tippers and guests; transactions to the hub per month; imports of the card package by other realms; percentage of claim flows finished (from editor logs).

## 8b. First users (go-to-market for the retention prize)
- Start with gno.land's own builders: the hackathon's 600+ registered hackers and the Discord community already hold testnet GNOT, have profiles to fill, and are the most likely first tippers.
- Offer the card and the supporter-perks check (F25) to other hackathon projects; one import meets the adoption criterion.
- Team-funded wallets never count, so every demo and test wallet is excluded from the usage numbers we report.
- Post at least two public updates a month (the owner's channels, H-6).

## 9. Risks and open checks (NOT VERIFIED until tested)

| # | Question | Why it matters | How to check |
|---|---|---|---|
| R1 | Can Adena sign `MsgAddPackage` from a web page? | F1 depends on it | Read `refs/adena-wallet` inject handlers; test on onyx |
| R2 | Storage deposit and gas cost of deploying a small home realm | Onboarding cost for new users | Deploy one on onyx with gnomcp, read the fees |
| R3 | Are mainnet GNOT transfers still locked, and does that block `-send` to a realm? | Tips and goals on mainnet | Query mainnet params; small test send |
| R4 | Does Adena support session keys? | F5 | Adena source; test |
| R5 | Does a tx to a user-owned home realm count for retention? | Metric design | Ask the organisers in Discord |
| R6 | Does gnoweb render `r/<address>/home` for users without a name? | Users without names | Handler code says yes (`namespaces` includes the address); confirm live |
| R7 | Reuse of moul's reactions package | F11 | Read the package and its licence |
| R8 | Would judges see it as "a Linktree clone"? | Creativity score | Lead the demo with the empty official profile page, which is a Gno-only angle |

## 10. Competition (hackathon, 356 entries, `competitors.md`)
- No link-in-bio or profile-page entry.
- Nearby entries: Handlebar (GitHub ↔ address link: integrate, not compete), OnTab and Mandate (subscriptions), TipBoard, KudosLeague (tipping boards).
- moul's `r/moul/x/daily/linktree/v1`: three functions (`SetBio`, `AddLink`, `RemoveLink`), 0 profiles on mainnet. A coding demo, not a product.

## 11. Release plan
- **v0 (hackathon):** F1–F15, F17, F18, F20–F26 on onyx, with README and demo video (proposed; H-1).
- **v1 (month 1 after):** mainnet, F16, F19 upstream proposal (F13 shipped in v0).
- **Monthly:** new templates and blocks, card versions, integrations requested by projects.
