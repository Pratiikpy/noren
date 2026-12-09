# Build status

The single progress list for [GOAL.md](GOAL.md). States: PASS, FAIL, PENDING, BLOCKED. A row moves to PASS only with evidence a reader can check.

## Phase 0: unknowns

| Item | State | Evidence |
|---|---|---|
| Spikes R1 to R8 | Done, see VALIDATION.md | [docs/VALIDATION.md](docs/VALIDATION.md) |
| T-1 to T-21 | **Done, 2026-12-09.** All PASS; T-15 (flood bounds) and T-19 (admin switch) leave named checks for the hub's release gate | [docs/TEST-PLAN.md](docs/TEST-PLAN.md) §2, with tx hashes for every on-chain step |
| PRD v0.2 matches the prototype | PASS | docs/PRD.md: F1 nym names, F13 secrecy note, F20–F23 added, v0 release list updated |
| ARCHITECTURE, USER-JOURNEYS, SECURITY docs | PASS (v0.2, updated with the Phase 0 results) | docs/ARCHITECTURE.md, docs/USER-JOURNEYS.md, docs/SECURITY.md |
| v0 feature set locked | PASS | the owner, 2026-12-09 (HUMAN.md) |

## Phase 1: foundations

| # | Item | Done checks | State | Evidence |
|---|---|---|---|---|
| 1.1 | Repository and tooling | git repo; layout per ADR-2; `scripts/check.py` runs fmt, lint, tests and every audit-harness rule on every package; dependency vendoring (ADR-12); `scripts/deploy.mjs` deploys through gnomcp byte for byte; CI on Linux at onyx's release | PASS | `python scripts/check.py`: "audit harness: 30 records, all clean / all checks passed"; `.github/workflows/check.yml` (not run until the repository is pushed, H-3) |
| 1.2 | Package `p/nym-noren001/noren/v0` | Types, limits, validation, five curtains, five tip units, page and card rendering with escaping; hostile-input tests; harness clean; deployed on onyx and read back | PASS | 10/10 tests; harness clean; deployed on onyx 2026-12-09 through gnomcp (agent key g176nfw…wud5d); live read `gno_eval CheckURL("https://example.com") == nil` → `true` |
| 1.3 | Hub `r/nym-noren001/hub/v0` (superseded by v1, ADR-15) | Every v0 hub feature (pages, tips, goals, wishlist, paid links, reactions, ema, seals, admin freeze); payment guards; bounded storage; escaped text; harness clean; independent audit; deployed on onyx and proven with real calls | PASS | hub + storage tests pass; harness clean; gno-auditor findings all fixed; deploy tx `fcd0849a4e0fa783b921d9b1979ffd8fb847d09a7e029a15218298f1252a261d` (h 1729518), live render read back; `OpenPage` for Noren tx `ba48ce9a08fb18b4bdf6b03f817413d0d70cc2b409f8a880789d631373febfee` (h 1729546); `HasPage(g15xvy…f8ey)` → `true` after the app claim |
| 1.4 | Home realm template `r/<name>/home` | Owner-only Set and Publish, Manifest, Render with hub blocks and seals, gnoweb edit form, Card; harness clean; deployed from the app through Adena and shown at `/u/<name>` | PASS | 5 tests; harness clean; Noren's own page redeployed tx `64067da0c1ca6c0759016563d0f67bd5176582e1c35c63ce40d9ef5c6420747f`; a user page claimed through the app with real Adena: tx `86c04f78132f49813472a6852cf7a3cd9545a370595241bcdb88417e1c196689` (h 1729618, indexer success=true); `Fields()` reads back "Fan Test 暖簾"; screenshot of onyx.testnets.gno.land/u/nym-norenfan001 checked, no console errors |
| 1.5 | Web app shell | Design system, nav, footer, editor at /make, public page at /<name>, publish dialog, landing at / | PASS | Landing ported (hero scene, marquee, five template pages drawn by the live PageCard, try-it preview, goal counter, blocks, how, why, pricing, FAQ, CTA); claim form sanitises input ("Hana Mori 99!" → /make?name=hanamori, prefilled) and "Use this curtain" → /make?theme=fuji with Fuji selected; costs corrected to measured values (≈0.35 GNOT to open, from tx 86c04f78…: deposit 0.3243 + fee 0.023); reduced motion respected; screenshots of hero, gallery, goals and try-it checked at 1440 px; zero console errors on /, /make, /<name>. Real Adena claim on onyx: tx 86c04f78132f49813472a6852cf7a3cd9545a370595241bcdb88417e1c196689 shown live in the dialog, app and gnoweb. 24 vitest tests; tsc and eslint clean |
| 1.6 | Deploy pipeline | — | BLOCKED on H-2 (server and domain) for the public URL; everything else proceeds | — |

## Phase 2: the core loop

| # | Item | Done checks | State | Evidence |
|---|---|---|---|---|
| 2.1 | Claim and editor | Name check, live preview, progress, publish with cost and error states; claim, edit and template upgrade | PASS | Claim through Adena (Phase 1, tx 86c04f78…6689). Upgrade of an older home onto the current template with content kept: tx cf556518…, `isCurrentTemplate` proven against the live onyx source (`NOREN_ONYX=1` test). A hub page without a home now claims instead of calling `Publish` on a realm that does not exist |
| 2.2 | Links | Add, reorder, remove, import pasted links | PASS | In the editor with real Adena: added "My zine 暖簾", imported "Shop - https://shop.example.com", a bare YouTube URL, a `javascript:` line and junk ("2 links brought over, 2 skipped"), moved the zine up, removed the old link, published: tx `81a22bf079511f7734a63a4b1ebfedc38f055a2d647603797353d1e98d523894` (h 1731751); `Fields()` reads back exactly that order; shown in the app and on gnoweb |
| 2.3 | Curtains, photo, bio | Five curtains, bio, photo link; photo upload to IPFS | PASS (upload BLOCKED on H-9) | Curtain and bio published and read back. Photo link: a `javascript:` photo is refused in the editor with an announced alert; a GitHub avatar published and shown in the app (round frame) and on gnoweb at 128 px, because the home template now asks the host for a small image (`sizedAvatar`, 8 test cases, sized URLs still pass `CheckAvatar`); before that gnoweb showed it at its full 460 px. The template change went out through the editor's upgrade flow. IPFS upload BLOCKED on H-9 (pinning service) |
| 2.4 | Tips | Unit picker, any amount, public message, thank-you note, seal, recent supporters; balance and chain checks before signing | PASS | Real Adena tip through the sheet on hub v1: tx `1bd3ecdcf080f7086a9956859e3c6a9729d8a274707e1a3b0ba47871d3dfa3a6` (h 1731643, 658 bytes stored); owner balance 7,956,280 → 10,956,280 ugnot (+3,000,000 exactly); `Support` → 1 tip, 3,000,000; `SupportedPages(fan)` → [Noren]; done screen shows the seal, the owner's thank-you note and the tx link; app and gnoweb screenshots checked, no console errors. Storage cut ~4–10× (ADR-15). 10 tip-rule tests |
| 2.5 | Public page, every state | Empty, loading, not found, wallet missing / disconnected / connected / empty balance, own page | PASS | Captured and read: loading ("Opening the curtain…", first streamed paint); empty page; not found (real 404 from `src/proxy.ts` for impossible handles, `noindex` soft 404 for well-formed names, per Next 16 docs); no Adena ("Looking for the Adena wallet…", then "Tipping needs Adena… Get Adena"); disconnected (Connect Adena); connected with balance; connected with 0 GNOT ("This needs 1.105 GNOT…", faucet link, Send disabled); own page refused (unit test, as the hub does). No console errors in any of them
| 2.6 | Claim after tipping (F24), tip from gno.land (F26) | F24: a fan without a page is sent into the claim flow and the seal shows once live. F26: gnoweb tip links work with Adena | PASS | F24 with a new Adena account (g1nhguez…ex3av, funded through Adena Send): tipped Fan Test 1 GNOT, tx `036002ca5c86056c2ea1f6e9d67c66595069f5b1456ee449d67a4b6d3b3c98cb` (h 1732207); the done screen said "Your seal is waiting"; Open my page → /make, already connected, chose nym-sealfan001; one signature did Register + AddPackage + OpenPage, tx `e859a6c6a3fc7371b96e80bcba1063e05b55802525a04a55f77cf1dfda7602b9` (h 1732221); the new page shows the 応援 seal for nym-norenfan001 in the app and on gnoweb; `SupportedPages(fan)` → [g15xvy…f8ey]. F26: tx `893503deddbede902cb8b4306977a8af5d033f0e89b573fe3117334052a7e7e1` (gnoweb link opened Adena directly) |

Phase 2 exit (a stranger opens a link, connects Adena, tips; both sides see it): **met** with a brand-new wallet. Its tip moved 1 GNOT to the owner, the supporter appears on the owner's page, and the seal appears on the fan's own page once opened (tx hashes above). Only the IPFS photo upload is open, BLOCKED on H-9.

## Phase 3: money that waits

| # | Item | Done checks | State | Evidence |
|---|---|---|---|---|
| 3.1 | Goals | Owner starts a goal (title, target, length) with checks before Adena; fans pledge from the page; the owner withdraws a reached goal; backers take back pledges to a missed or cancelled goal, with no owner action needed; every goal state shown; costs shown from measurements | PASS | **Goal A** (fills, pays out): started in the editor by nym-norenfan001, tx `750781960c3f98f7…` (2 GNOT, 19,636 blocks); Account 2 pledged 2 GNOT from the page sheet, tx `4de254e9f258bc01…`; status `succeeded`; owner withdrew from the editor, tx `8e5544c817997591…`; owner balance 25,758,994 → 27,749,858 ugnot (= +2,000,000 − 8,636 fee − 500 storage); status `withdrawn`; page shows "Funded and paid out". **Goal B** (misses, refunds): nym-sealfan001 started 50 GNOT over 118 blocks, tx `69f062c6b2edb315…`; Account 1 pledged 1, tx `54628bb07c401695…`; Account 3 pledged 0.5, tx `ba2afd7e4bf0da8a…`; after block 1732811 status `failed`; each backer used the page's refund sheet: tx `db93d4d91b20ede8…` (Account 1: +989,816 = 1,000,000 − 15,184 fee + 5,000 storage back), tx `f8e0ad7c7c52f0c2…` (Account 3: +491,905 = 500,000 − 13,195 + 5,100); refunded 1,500,000 = raised. Refused correctly: a refund before the deadline, a target under 0.01 GNOT, a goal shorter than 100 blocks, a pledge over the balance. 9 goal-rule tests |
| 3.2 | Wishlist | Owner edits up to 10 items (name, icon, cost); tips after saving fill them in order; progress on the page; saving warns that progress restarts | PASS | Saved 2 wishes in the editor, tx `66c03fd4594fcba8…` (1,385 bytes); a 2.5 GNOT tip, tx `7de75269505f02a6…`, filled "Risograph ink" 2/2 and "Stapler 暖簾" 0.5/3 (`GetPage` wishes read back); bars shown on the page; an empty name caught before Adena. 4 encoding tests |
| 3.3 | Paid links | Owner adds a paid link (URL never on chain); a fan unlocks it and only that wallet sees it; nobody pays for a link that cannot open; the link a buyer saw is the one they pay for | PASS | Unlock service (ADR-17) with an independent security review (162k-token reviewer): every finding fixed and tested (13 service tests with real secp256k1 signatures and SQLite). Live on hub v2: owner signed a challenge naming the site, then SetPaidLink tx `c3d8e1634b01ee78…` (hash only on chain); a fan passed the deliverability check, paid with the pinned hash, tx `446029a34e785a0b…`, signed once and received the URL; `HasUnlocked` → true. A link listed without its URL stored (tx `7b26028f41c9ea57…`) shows "Don't pay for it now" and no pay button. Attacks refused live on v1: non-payer 402, replay 401, non-owner store 403; URL absent from gnoweb HTML |

Phase 3 exit (one goal fills and pays out, another misses and refunds every backer, with real browsers and chain reads): **met** on hub v1, tx hashes above. Hub v2 keeps the goal code unchanged; its tests cover both outcomes.

All network costs now come from one measured table (`app/src/lib/costs.ts`, ADR-16), and the copy matches it: opening with a new name ≈ 0.6 GNOT (measured 0.549 deposit + 0.052 fee), with an owned name ≈ 0.35.

## Phase 4: community

| # | Item | Done checks | State | Evidence |
|---|---|---|---|---|
| 4.1 | Ema wall | Hang a wish (checked, cooldown explained before Adena), owner pins and hides on their own page, hidden wishes gone for visitors and on gnoweb, bounded wall | PASS | Live on hub v2 with Adena: a page's first wish tx `a1e7fe32147afcc8…` (542 bytes, chunk opened), the next `13b3ef86cbdfd9ba…` (90 bytes, packed, ADR-18); a third right away refused in the app ("Wait about a minute"), no Adena window; owner pinned tx `56973d377bedb7f3…` and hid tx `24500294b2979934…` from their own page; visitor view and gnoweb show only the pinned wish; owner sees the hidden one dimmed with "hidden from visitors". Wall bound and pinned-outlives-chunk covered by hub tests |
| 4.2 | Reactions | One of each kind per wallet; the wallet's own reactions shown; a repeat refused before Adena | PASS | React tx `ddc8f502f114da4a…` (503 bytes, first on the page); count 1 and highlighted for that wallet only (read with qeval of the hub's record lookup, `reactedKinds`); a repeat refused in the app ("You already reacted with that one") |
| 4.3 | Discover | Opt-in directory from the chain, sort (most loved, newest, almost at goal) and search, unlisting honoured, phone and desktop | PASS | `/discover` reads every listed page from hub v2 `Street` with names, home content and goals (cached one minute); sort, search, empty states and card links driven in Playwright, no console errors; Seal Fan unlisted from the editor with Adena, gone from `Street` and from `/discover` within a minute, then relisted and back; phone width 390 px has no overflow (screenshots looked at); sort/search rules unit-tested (4) |
| 4.4 | Quick edits (session keys, F5) | One Adena approval; content edits publish with no wallet window; the key can touch only the home realm and spend ≤ 0.5 GNOT a day; settings changes still use Adena; expiry, revoke and budget fall back to Adena with the reason shown; every key on the account can be switched off; works under the production CSP | PASS | On onyx with Adena: session created for `vm/exec:gno.land/r/nym-norenfan001/home`, 500000ugnot / 86400 s (read back with `getSessions`); bio edit with no Adena window, tx `871d860c9d75c8a9` recorded as the owner's own `Publish`, 16,380 ugnot counted against the session; a price change opened Adena with `Publish` + `OpenPage`; revoking behind the editor's back moved the same edit to Adena with the reason shown, on dev and on the production build; turn off from the panel left 0 sessions on chain; a key made in another browser listed and switched off from here (0 sessions after); production build (`next build`, CSP on) published by session in 3 s, tx `3ae84c20d1…`, zero console errors on every page; Adena account switch reloads the editor for the new page. 8 unit tests (paths, key encoding, budget, error sorting). Security review: no critical findings; all HIGH, MEDIUM and LOW findings fixed (ADR-20). Ed25519 keys refused by Adena (recorded) |

**Phase 4 exit:** all four items PASS with on-chain proof and screenshots (above).

## Phase 5: Studio and helpers

| # | Item | Done checks | State | Evidence |
|---|---|---|---|---|
| 5.1 | Studio (F22) | Supporters, last 30 days, all-time, goal; where money came from (30d, 90d, all); recent activity; CSV export; share kit; keys; read from the indexer and checked against the chain; every state; phone and desktop | PASS | `/studio` reads the page's hub events from the indexer by event attribute, with each block's time, and reconciles them with the hub on chain (tips + unlocks = `TippedUgnot`, supporters, each goal's pledges and refunds); a warning shows when they differ. Real activity made for it with Adena: goal set by the owner, a 0.4 GNOT tip and a 0.3 GNOT pledge from Account 3 with messages; Studio showed 1.2 GNOT all-time (0.4 + 0.3 + 0.5 unlock), goal 10%, every event linked to GnoScan, check OK. CSV downloaded and read (one row, formulas defused by test). States: no Adena, not connected, no page (Account 3), loaded, indexer error; follows Adena account switches. Phone 390 px no overflow (screenshots looked at). 7 unit tests on a live indexer capture |
| 5.2 | Share card (F18) | A 1200×630 card of the page (photo, name, path, bio, supporters, price, goal) for link previews; `/s/<name>` serves it and sends people on to `gno.land/u/<name>`; owner photos fetched without SSRF; missing pages 404 | PASS | Cards rendered from chain data for Fan Test (photo, goal 10%) and Seal Fan (initial fallback), Japanese glyphs from server-side font subsets (images looked at). `/s/nym-norenfan001` carries og:image, og:title, og:url = gnoweb and `summary_large_image`; a browser landed on `onyx.testnets.gno.land/u/nym-norenfan001`; `/s/nobody-here-xyz` 404 + noindex; our own `/<name>` pages now carry the card too. Photo fetch: https only, every resolved address must be public and the socket is pinned to it, no redirects, 5 s, 2 MB, PNG/JPEG by magic bytes (6 tests, one live). Studio has "Copy share link". **Depends on H-2:** og:image URLs are absolute from `NEXT_PUBLIC_SITE_URL`, so previews work once the site has its public domain |
| 5.3 | Alerts (F17) | Opt-in Telegram and Discord pings from hub events | PENDING | — |

## Phase 6: surfaces and polish

| # | Item | Done checks | State | Evidence |
|---|---|---|---|---|
| 6.1 | Landing with real counts (F23) | The landing shows live totals from the hub on chain, says where they come from, hides itself if the chain can't be read, phone and desktop | PASS | `LiveCounts` reads hub-wide totals with one read-only evaluation of the hub's own state on onyx (3 pages, 0.91 GNOT sent, 0.3 GNOT pledged, 4 wishes, 2 seals at the time), cached 5 minutes; a live test checks the on-chain sum against every listed page read one by one (`NOREN_ONYX=1`). Desktop and 390 px screenshots looked at, no overflow, no console errors. A query's gas limit bounds how many pages one evaluation can sum: the next hub version should keep running totals (noted in ADR-22) |
| 6.2 | Layouts, motion, accessibility, speed | Every view on desktop and phone; reduced motion; keyboard and screen reader; speed on a mid-range phone | PENDING | — |
| 6.3 | Card package and perks reads for other projects (F25) | Documented with an example realm; one real integration offered | PENDING | — |

## Phases 7 to 8

Not started. Each feature gets its row, with done checks written before it is built (GOAL.md, loop step 1).

## Design reference

| Item | State | Evidence |
|---|---|---|
| Clickable prototype (home, page, make, discover, studio) | Done, version 8 | `prototype/index.html`, published as a private artifact. Checked at 1920, 1440, 1024 and 390 px; no page errors; no horizontal overflow; tip, unlock, name check, cancel and publish flows driven by Playwright |

## Carried into Phase 1 (from Phase 0)

- Build `Manifest()` slot hashing with the editor (T-4).
- Hub release-gate tests: size bounds, per-fan rate limits, flood run on onyx (T-15); the admin switch that stops new goals in an old version (T-19); refunded amounts leave the displayed total (T-19).
- Measure every fan action's storage on the real hub against the ADR-9 budget (T-13). Tips done (ADR-15); pledges, unlocks, reactions and wishes are measured in their phases.
- The app checks the balance and the chain ID before every signature (T-17).

## Cuts, mocks and postponements

None in the product yet. The prototype simulates every chain call; that is expected and does not count toward any feature.
