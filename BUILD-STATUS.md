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
| 2.5 | Public page, every state | Empty, loading, not found, wallet missing / disconnected / connected, own page | PENDING | Empty, disconnected and connected states seen in real runs; own-page refusal unit-tested; a handle that can never be a page (gno.land's own name rule fails) gets a real 404 from `src/proxy.ts` with the designed not-found page; a well-formed name without a page shows the not-found page with `noindex` and status 200, as Next 16 documents for request-time checks under Cache Components (loading.md, "Status codes"); loading and wallet-missing not yet captured |
| 2.6 | Claim after tipping (F24), tip from gno.land (F26) | F24: a fan without a page is sent into the claim flow and the seal shows once live. F26: gnoweb tip links work with Adena | F24 PENDING · F26 PASS | F26: clicked "×1 · 1 GNOT" on onyx.testnets.gno.land/u/nym-noren001; Adena opened `Tip` on hub v1 with 1 GNOT; tx `893503deddbede902cb8b4306977a8af5d033f0e89b573fe3117334052a7e7e1` (h 1731692); `Support` → 2 tips, 4,000,000. F24 is built (prompt plus link into /make); needs a second Adena account without a page to drive it |

Phase 2 exit (a stranger opens a link, connects Adena, tips; both sides see it): met for an existing fan. Still to run: the F24 path for a fan with no page.

## Phases 3 to 8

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
