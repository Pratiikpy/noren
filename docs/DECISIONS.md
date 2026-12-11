# Decisions

Why each technical choice was made. Each record says what was decided, why, what was rejected, and what is still unproven. A decision that a test overturns is marked **Superseded**, with a link to the record that replaces it.

## ADR-1: fan actions go straight to the hub

- **Decided:** 2026-12-08.
- **Choice:** every fan action (tip, pledge, wish, reaction, unlock) is a direct user transaction to the Noren hub realm. A home realm never forwards a user's action to the hub.
- **Why:** the retention prize counts only "transactions directly calling the project's realms", and "cross-realm calls from another realm do not count" (the hackathon rules on [DoraHacks](https://dorahacks.io/hackathon/gnome-tavern/detail)). One audited realm also holds all the money logic.
- **Rejected:** tips handled inside each user's home realm. That spreads money logic across thousands of copies, makes audits impossible, and likely doesn't count toward retention.
- **Unproven:** whether owner edits to their own `r/<you>/home` count (assumed not).

## ADR-2: repository layout

- **Decided:** 2026-12-09.
- **Choice:** a single repository rooted at `noren/`:
  - `gno/p/noren/v0`: the shared package;
  - `gno/r/noren/hub`: the hub realm;
  - `gno/r/home-template`: the home realm source the app fills in;
  - `app/`: the web app;
  - `services/`: the share card and alerts;
  - `scripts/`: deploy and reseed for gnodev and onyx;
  - `docs/`.
- **Why:** one place for realms, app and scripts keeps one version number per release, which the retention prize's monthly releases need.
- **Unproven:** the real namespace for `p/` and `r/` waits on T-1; the folder names above follow it.
- **As built (2026-12-11):** `gno/p/noren`, `gno/p/page`, `gno/p/blocks` (packages, one folder per version), `gno/r/hub` and `gno/r/perks` (one folder per version), `gno/r/home` (the home template), `app/` (the web app, including the share card, the unlock service and the alert worker, which runs inside the app's server process), `scripts/`, `docs/`, `prototype/` and `spike/`. There is no separate `services/` folder.

## ADR-3: web app stack (proposed, confirm in Phase 1)

- **Choice:** Next.js with TypeScript.
  - Adena's injected API (`window.adena`) signs.
  - `@gnolang/gno-js-client` and `@gnolang/tm2-js-client` 4.0.0 read the chain (the versions Adena and GnoScan use, per the package.json of [onbloc/adena-wallet](https://github.com/onbloc/adena-wallet) and [onbloc/gnoscan](https://github.com/onbloc/gnoscan)).
  - The indexer GraphQL feeds Studio and Discover.
- **Why:** Next.js gives server routes for the share card (OpenGraph image), alert webhooks and the paid-link unlock check (T-9) in the same deployable. GnoScan, the official explorer, uses it.
- **Rejected:** a static single-page app. It would need a second server anyway for share cards and unlocks.
- **Unproven:** the session-key signing path in the browser (T-7).

## ADR-4: home realms are private and store slots

- **Decided:** 2026-12-08 (spike in [VALIDATION.md](VALIDATION.md)).
- **Choice:** each `r/<you>/home` is `private = true` and keeps profile, links and layout as slots in an `avl.Tree`, following `r/moul/home`. New templates ship by redeploy plus a slot re-push. Only strings cross between a home and the hub.
- **Why:**
  - A deployed realm path cannot be changed, and gnoweb only reads `/home`.
  - The private redeploy was proven on onyx.
  - A private realm panics if its objects cross to another realm.
- **Rejected:**
  - Versioned home paths: gnoweb wouldn't show them.
  - A runtime-switchable renderer: the security guide warns against calling code chosen at runtime.
- **Unproven:** state reset and re-push (T-4), and mainnet redeploy timing.

## ADR-5: the chain is the truth

- **Decided:** 2026-12-09.
- **Choice:** balances, supporters, goals and pages are read from the chain. The indexer, the app's cache and any off-chain service are views that can be rebuilt from it.
- **Why:** Noren's promise is that the page outlives Noren. Every page must stay readable from gnoweb with no Noren server.

## ADR-6: names follow gno.land's own rules

- **Decided:** 2026-12-09.
- **Choice:** the claim flow registers a free `nym-<5–13 letters><3 digits>` name through `r/sys/namereg/v0`, or uses the wallet address. Noren never invents its own naming.
- **Why:** the rules were read from the mainnet render of `r/sys/namereg/v0` on 2026-12-08: free, one signature, reserved prefixes. Vanity names are granted only through GovDAO.
- **Unproven:** registration from a web page on onyx (T-5).

## ADR-7: fans act through transaction links, not forms

- **Decided:** 2026-12-09.
- **Choice:** on `gno.land/u/<name>`, fan actions are transaction links to the hub. `<gno-form>` is used only for owner edits on the home realm.
- **Why:** `render.md`: "`<gno-form>` posting to a different realm" is impossible, because the action is hardcoded to `/r/{realm}`. Forms on a home page would call the home realm, and the home would have to forward to the hub. That breaks ADR-1 and the retention count.
- **Unproven:** whether a transaction link can prefill the GNOT amount (T-12).

## ADR-8: growth and adoption are product features

- **Decided:** 2026-12-09.
- **Choice:** claim-after-tipping (F24), supporter perks for other realms (F25) and tipping from gno.land itself (F26) are v0 features, not marketing extras.
- **Why:** the retention prize pays for unique users, direct transactions and imports by other projects. These three features are how each of those numbers grows without team-funded wallets.

## ADR-9: per-fan records are packed into shared chunks

- **Decided:** 2026-12-09, from T-13.
- **Choice:** supporters, seals, ema entries, reactions and pledges are stored as compact records packed into fixed-size chunks (64 records per chunk) under each page, not as one `avl.Tree` entry each. The owner pays the first chunk's setup when the page opens.
- **Why:** on onyx, one tree entry per new fan locked 2,090 bytes (0.209 GNOT) of storage deposit, paid by the fan. A packed record locked 61–63 bytes (≈ 0.006 GNOT). The fan's first action falls from ≈ 0.21 GNOT to ≈ 0.01 GNOT.
- **Cost:** lookups such as `IsSupporter` scan a page's chunks; the chunk size bounds the rewrite gas. Measure both again on the real hub.

## ADR-10: editing sessions may pay network fees only

- **Decided:** 2026-12-09, from T-7.
- **Choice:**
  - `allow_paths` = the owner's home realm only;
  - `spend_limit` = 0.5 GNOT;
  - `spend_period` = 86,400 s;
  - an expiry the owner picks (default 7 days).
- **Why:** the chain counts the gas fee as spending, and a session without a spend limit cannot even pay its own fee. The home realm has no payable function, so the limit can only ever pay fees. Studio shows "Can spend: network fees only, up to 0.5 GNOT a day".

## ADR-11: text is sanitised once, when it is written

- **Decided:** 2026-12-09, from the package tests.
- **Choice:**
  - The hub and the home realms validate input and run the sanitizer when a value is written.
  - They store the escaped markdown, which `Render` concatenates.
  - The curtain banner is encoded once per theme change, not on every render.
- **Why:** rendering a page with the sanitizer inside `Render` used about 166M gas in tests, and that runs again for every viewer. Running it on write charges the writer once (the T-15 spike measured about 4M gas per wish) and keeps renders cheap.
- **Rule:** stored escaped text is never escaped again: `sanitize` is not idempotent ("wrap once").

## ADR-12: Windows toolchain workarounds

- **Decided:** 2026-12-09.
- **Choice:** `scripts/sync-deps.py` vendors every imported `/p/` package from the local gnolang/gno checkout into `gno/vendor` (gitignored), and `gno/gnowork.toml` makes the workspace resolve them. `scripts/check.py` treats any "runtime error" in tool output as a failure.
- **Why:** on this Windows machine the gno binary builds package paths with backslashes, so its download cache fails ("bad pkg path"), and type errors surface as a nil-pointer crash instead of a message. CI runs the same checks on Linux at the release onyx runs (v1.8.0-rc.1).

## ADR-13: capped buckets that spill one level deeper

- **Decided:** 2026-12-09, from the hub security audit (finding Y3).
- **Choice:** a record bucket holds at most 64 lines.
  - A new record goes into the first bucket along its address's path that has room: `<prefix><a[2]>`, then `<prefix><a[2]><a[3]>`, and so on.
  - Lookups walk that path until a bucket is missing.
  - Emptied buckets are kept, so deeper ones stay reachable.
- **Why:** with one uncapped bucket per first character, anyone could grow a victim's bucket on purpose (cheaply, with free reactions) and raise the gas of the victim's refunds without limit. With a cap, a lookup reads at most 64 lines per level, and filling a path only pushes new records deeper.
- **Kept from ADR-9:** a new fan still usually adds one short line (≈ 62 bytes).
- **Rejected:**
  - One bucket per two characters from the start: about 1,000 buckets per page, so most early fans would pay for a new bucket.
  - One B+tree entry per fan: about 461 bytes each.

## ADR-14: honest limits of all-or-nothing goals

- **Decided:** 2026-12-09, from the hub security audit (finding Y1).
- **Choice:** goals show their number of backers and their largest single pledge, on the page and in `GoalView`. The copy never claims an owner cannot top up their own goal.
- **Why:** an owner can pledge to their own failing goal from a second wallet, reach the target and withdraw everything. No chain rule can tell their second wallet from a fan, so the product shows how a goal was funded instead of promising what the code cannot enforce.

## ADR-15: storage measured per tip; hub v1 with a shared top bucket and packed recents

- **Decided:** 2026-12-09, from the first real tips on onyx.
- **Finding:** a fan's tips on hub v0 locked far more storage deposit than ADR-9 suggested. Measured from the indexer's `StorageDepositEvent`:
  - a repeat tip from the same fan: 675 bytes (0.07 GNOT);
  - a new fan on a page that already had supporters: 1,662 bytes;
  - the first supporter of a page: 2,023 bytes.
  - Two causes:
    - every payment prepended a struct to a slice, which stores a new object and a new array each time;
    - buckets started at one per first address character, so a page's early supporters each opened their own B+tree entry (~460 bytes).
- **Choice:**
  - Records start at level 0, one bucket keyed by the prefix itself, shared by the first 64 records before spilling along the address path as in ADR-13.
  - Recent supporters are one packed string of at most 10 lines, `fan|ugnot|height|kind|message`. The message is last and may contain `|`; line breaks are impossible because every message passes `noren.CheckLine`.
- **Measured on hub v1** (same calls, onyx):

  | case | v0 bytes | v1 bytes |
  |---|---|---|
  | repeat tip | 675 | 89 (62 from gno.land) |
  | new fan, page with supporters | 1,662 | 622–627 |
  | first supporter of a page | 2,023 | 691 |
  | second page opened | — | 3,206 |

  The very first page and first tip in a fresh hub allocate the tree itself (12,258 and 5,679 bytes); the deployer absorbs both at launch by opening Noren's own page and tipping it once.
- **Path:** onyx's `hub/v0` is public and cannot be replaced, so v1 is the release path. Home realms import the hub, so an older home is redeployed onto the current template, with the owner's content, the next time they publish (`isCurrentTemplate`, `PublishPlan.mode = "upgrade"`).
- **App estimates:** `tipStorageBytes` = 750 bytes for a first tip to a page, 120 for a repeat, plus 1.25 × the message's UTF-8 bytes, at 100 ugnot per byte. The chain charges only what is stored. A real app tip with a 37-character message stored 658 bytes against an estimate of 806.
- **Rejected:** sharing seal buckets across fans (`f/` keyed by fan address chars). It would save ~460 bytes per new fan but make every tip rewrite other fans' records (more gas per tip, larger rewrites) and weaken the per-fan bound from ADR-13.

## ADR-16: one table of measured network costs; Adena sets the gas

- **Decided:** 2026-12-09, Phase 3.
- **Finding:** Adena simulates every transaction and replaces the gas a dApp sends with about 1.1 × the gas used, at the floor price of 1 ugnot per 1,000 gas. The app tip `1bd3ecdc…` asked for 15M gas and went out with 22.6M wanted, 20.6M used. Pledges use 24–27M gas, so a fixed 15M budget would have been wrong for anything but an estimate.
- **Choice:** `app/src/lib/costs.ts` holds every gas and storage budget, each the highest measured value plus headroom, with the measurement cited.
  - `send()` checks the balance against them before Adena opens.
  - The sheets show them as "≈".
  - The landing and editor copy uses them.
  - A test asserts each budget stays above every measured value.
- **Measured** (onyx, indexer `StorageDepositEvent`/`StorageUnlockEvent`):
  - new name 2,342 bytes;
  - home plus hub page 3,147–3,206;
  - goal 1,484–1,506;
  - pledge: 581–1,175 when it is the backer's first on the goal, 125 when the goal's pledge bucket exists;
  - wishlist of 2: 1,385;
  - withdraw: 5;
  - refund: −49 to −51 (the pledge line; the supporter record and seal stay);
  - fees 8,636–81,856 ugnot.
- **Consequence:** opening a page with a new name costs about 0.6 GNOT, not 0.35. The copy says both cases.

## ADR-17: the unlock service runs inside the app, on Node's built-in SQLite

- **Decided:** 2026-12-09, Phase 3.3.
- **Choice:** the unlock service is three Next.js route handlers (`/api/challenge`, `/api/paid-links`, `/api/unlock`) over `src/server/`.
  - Storage is one `node:sqlite` file (Node 24, no native dependency) holding single-use challenges and paid-link URLs sealed with AES-256-GCM.
  - The sealing key is `NOREN_UNLOCK_KEY` (32 bytes, base64). Without it the routes answer 503 and the rest of Noren works.
  - The authenticated data binds each sealed URL to its page, link and on-chain hash.
- **Why:** paid links need exactly one secret-holding component (T-9). Running it in the app keeps one deployment (ARCHITECTURE). SQLite in-process is durable, transactional and has no server to operate. `spendChallenge` marks a challenge used in a single `UPDATE … WHERE used = 0`, so a proof works once even under concurrent requests.
- **Trust boundary:** the service decides nothing about money. Who paid is read from the hub (`HasUnlocked`), and which URL is current is fixed by the hash the owner put on chain. Losing the database means owners re-enter their URLs; buyers keep their on-chain unlocks.
- **Rejected:**
  - Storing the URL encrypted on chain: anyone with the key, or any future leak of it, exposes every link forever, and the ciphertext is public.
  - A separate service process: one more deployment, for no gain at this size.

## ADR-18: hub v2 packs the ema wall, pins a paid link's hash at unlock, and adds Street

- **Decided:** 2026-12-09, Phases 3 and 4.
- **Ema wall:** each wish was a struct in a chunk (measured on v1: 666 bytes for a one-character wish, 2,225 for a page's first). Chunks are now one packed string, `id|fan|height|hidden|text`, like recent supporters (ADR-15). Measured on v2: 82 bytes for a one-character wish.
- **Unlock pins the hash:** `Unlock(page, id, secretHash)` refuses if the link's hash changed since the buyer opened it. Without this, an owner could swap a link's URL in the same block a fan pays (security review). The gnoweb Unlock button carries the hash too.
- **Street:** `Pages(offset, count)` mixed offsets over all pages with a count of listed ones, so paging could skip pages. `Street(cursor, count)` returns listed pages with the stats Discover sorts by (supporters, tipped, reactions, opened, goal) and the cursor for the next call, reading at most 4 × count pages per call. A test walks five pages, three listed, two at a time.
- **Path:** v1 is public on onyx and cannot change, so the release hub is v2. Pages move by the editor's upgrade flow (ADR-15).

## ADR-19: page logic lives in p/page/v0; the code's deposit is charged at enable and the app budgets for it

- **Decided:** 2026-12-09.
- **Finding:** on onyx (inert code submission), gno.land's approver charges the package's storage deposit to the submitter when it enables the code, after the transaction. Adena never shows this charge.
  - Opening a page therefore really cost about 2.3 GNOT, not 0.6: the home template locked 17,681 bytes of code.
  - A wallet that could not pay it was left with a redeploy parked forever. The approver checks a redeploy over a live package once; nym-sealfan001 went live only after it was funded and resubmitted.
- **Measured** (deployer balance change around each enable, minus the fee):

  | realm | bytes |
  |---|---|
  | empty realm | 1,757 |
  | old template (own logic) | 17,681 |
  | logic moved to a package | 10,006 |
  | same, without the hub import | 9,859 |
  | a Page value plus Render only | 3,726 |
  | final template | **7,158** |

- **Choice:**
  - The page logic moves to `gno.land/p/nym-noren001/page/v0`: validation, Set and Publish, Manifest, Card, Render, the edit form and photo sizing. It is stored once and paid by Noren.
  - A page realm keeps its owner, a `page.Page` value (never returned), Set, Publish and Render. The app reads content with qeval `pg.Fields()`, falling back to `Fields()` for older templates.
  - Per-page `Card` and `Manifest` are dropped. The package's `Card` serves other projects (F15), and template detection replaced Manifest.
  - `Set` stays so gno.land's edit form keeps working. Prefilling a five-field Publish form with tab-separated links is NOT VERIFIED to round-trip.
- **App:** `costs.ts` budgets `homeCode` 7,600 bytes for every claim and upgrade, so the balance check covers the enable charge. The editor tells users part of the cost comes after Adena. A parked upgrade is detected (`vm/qpkgmeta_json` `pending`) and explained, including "add GNOT, then Try again" when the wallet is short.
- **True cost of a page now:** about 1.3 GNOT with a new name (2,342 + 3,147 + 7,158 bytes, plus fees), about 1.05 GNOT with an owned name.
- **Rejected:** keeping page content in a shared Noren realm, which would be cheaper. It breaks the promise that a page lives in its owner's own realm.

## ADR-20: quick edits sign page content only; settings stay with Adena

- **Decided:** 2026-12-09, building F5 (4.4).
- **Choice:**
  - The session's only path is the owner's home realm (ADR-10). An edit whose hub settings (unit, price, thanks, listing) did not change is one `Publish` call, signed with the session key and no wallet window. An edit that changes settings goes through Adena as before, with `Publish` and `OpenPage` in one signature.
  - Every edit now sends `OpenPage` only when the settings changed, which also saves about 10M gas on Adena edits.
  - If the session has expired, been revoked or used its day's budget, the same edit moves to Adena inside the publish dialog, which says why. A key the chain no longer has is forgotten.
  - The key is made in the browser, sealed in IndexedDB with a non-extractable AES-GCM key, and bound to the chain and the owner's address. It never leaves the browser.
  - The session key is sent as a protobuf `PubKeySecp256k1` inside the Any; raw key bytes are refused (`TxDecodeError: invalid field num 0`).
- **Why not add the hub to the session's paths:** the hub has payable and destructive functions (`Tip`, `CancelGoal`, `SetPaidLink`, `HideEma`). A stolen key could then cancel a goal and refund every backer, or spend the daily budget tipping. Keeping settings with Adena costs one window when prices change, which is rare.
- **Why IndexedDB and not a key derived from a wallet signature:** Adena's `SignArbitrary` gives no deterministic signature guarantee we can rely on to rederive a key, and a passphrase would add a step to every edit. The non-extractable wrap only protects the bytes at rest; script running in the page could still use the key. The chain bounds that case: home realm only, at most 0.5 GNOT a day, an expiry, and one-click revoke from any device.
- **Measured:** a bio edit by session cost 12,880 ugnot of fee and 3,500 ugnot of storage, both counted against the session budget (tx `871d860c…`).
- **After the security review (2026-12-09):**
  - Errors are sorted by the client's typed session errors and the chain's log, never by class names, which production builds minify. A spend over the limit keeps the key and moves that edit to Adena; only a session the chain confirms is gone or expired is forgotten. A network failure keeps the key.
  - A new key waits in a pending slot until Adena confirms, so a cancelled approval never disturbs a working key.
  - The panel lists every session the chain holds for the owner, from any browser, with "Switch off" for each and "Switch off every key", so a key on a lost or cleared browser can always be revoked from the app.
  - Budget and expiry are measured in block time. A broadcast that times out is checked against the chain before it is reported as lost.
  - The editor follows account and network switches in Adena (`window.adena.On`) and remounts per wallet.
- **Ed25519 tried and refused:** a non-extractable WebCrypto Ed25519 key would let script in the page use the key but never copy it. The chain verifies Ed25519, but Adena 1.23.1 refuses an Ed25519 `session_key` with `INVALID_FORMAT` before any prompt (two runs). Sessions are created through Adena, so the key stays secp256k1. Revisit when Adena accepts other key types.
- **Content-Security-Policy:** every response gets `script-src 'self' 'unsafe-inline'`, `connect-src` limited to this site and the chain's RPC and indexer, `frame-ancestors 'none'`, `object-src 'none'`, `base-uri 'self'`, `form-action 'self'`, plus `nosniff`, a referrer policy and a permissions policy. A nonce cannot be used with Partial Prerendering, and SRI with `script-src 'self'` was built and tried: it blocked Next's inline streaming scripts and hydration failed on every page (28 violations on `/`). Inline scripts are therefore allowed; scripts from other hosts are not. The app has no user-controlled HTML sink (the only two raw-HTML spots insert constants). Fonts are self-hosted with `next/font`, so no visitor request goes to Google.

## ADR-21: alerts run in the app server from the indexer, through an outbox

- **Decided:** 2026-12-09, building F17 (5.3).
- **Choice:**
  - A worker inside the app server, started by `instrumentation.ts` and holding a SQLite lease so only one process sends, reads new hub events from the tx-indexer (`getTransactions`, filtered to the hub's events, whole blocks, at most 3,000 blocks a tick) and queues one delivery per event, channel and page in an outbox with a unique key. A drain step sends them, retrying with backoff (30 s to 8 min, six tries).
  - On first start the cursor begins at the indexer's head: nothing from before alerts existed is sent.
  - Discord goes to a webhook for the owner's own channel, so Noren needs no Discord account. The webhook is checked with a test message before it is saved, sealed at rest like a paid link, and switched off with the reason shown in Studio when Discord says it is gone. Mentions are disabled and fans' words are markdown-escaped.
  - Telegram goes through a Noren bot: Studio gives a one-time `t.me/<bot>?start=<code>` link (12 random bytes, 10 minutes, single use, private chats only), and `/stop` unlinks. Messages are plain text. The bot token is the project owner's to create.
  - Kinds: tips, goal pledges (with "goal reached"), paid links, wishes, and goal reminders at 48 h and 8 h. Reading the switches needs nothing; every change is a signed Noren challenge with purpose `alerts`.
- **Why not a separate service now:** one process to deploy (hosting is still open), the same store and keys as the unlock service, and the lease already makes a second instance safe. The worker is one module, so it can move to its own process without changes.
- **Why the indexer and not chain polling:** the indexer filters by event and page in one query; reading every block from RPC would cost far more and miss nothing the indexer has. Studio's history uses the same queries.

## ADR-22: the landing's live numbers are summed on chain by a read-only evaluation

- **Decided:** 2026-12-09, building F23 (6.1).
- **Choice:** the landing shows pages open, GNOT sent to creators, GNOT pledged, wishes and seals, summed from the hub's own state by one read-only `qeval` that iterates `st.pages`. Cached 5 minutes; if the read fails, the band is not shown.
- **Why not the indexer:** these are totals the chain holds exactly; summing events would show an indexer's lag as fact.
- **Why not a hub change now:** hub v2 holds live pages and money; a v3 only to export totals would mean a migration. A query has a gas limit, so this works while the hub has hundreds of pages, not tens of thousands. The next hub version (needed anyway for mainnet) should keep running totals and export them.

## ADR-23: the share card ships its fonts and only draws pages that exist

- **Decided:** 2026-12-09, after the security review of 5.2 and 5.3.
- **Choice:** the card's two faces (M PLUS Rounded 1c ExtraBold, Zen Maru Gothic Medium, SIL OFL 1.1, unmodified, `app/src/server/fonts/OFL.txt`) ship with the server, about 7.4 MB, read once per process. A handle with no page gets one fixed Noren card, so nothing typed into a URL is drawn. Finished cards are cached per page for 5 minutes. Owner photos go through the guard in S-18.
- **Why not Google Fonts subsets per card:** each new text was a fresh fetch from Google, which an attacker could force with endless made-up handles, and the card depended on an outside service being up.
- **Indexer note, found while fixing the alert reader:** the onyx tx-indexer's `_or` drops rows when combined with other filters, a negative number in a filter matches nothing, and an empty result is `null`, not `[]`. The reader uses only height ranges and single-block index paging, checked against the live indexer.

## ADR-24: Japanese fonts are subset to what the site uses

- **Decided:** 2026-12-09, from the 6.2 speed pass.
- **Choice:** the two Japanese faces are served as three WOFF2 subsets (about 150 KB in all), built by `app/scripts/subset-fonts.py` from the bundled full fonts: ASCII and Latin-1, punctuation, arrows, CJK punctuation, full kana, full-width forms, and every kanji in `src/` (50 today). `src/app/fonts/charset.test.ts` fails when interface text adds a kanji the subsets lack. Only the heading face preloads.
- **Why:** served as Google's unicode-range slices, the two faces at three weights each produced about 700 `@font-face` rules in two render-blocking stylesheets of about 100 KB each, 99.97% unused (Lighthouse), and most of the landing's 5.7 s of style work.
- **Cost:** kanji a user types that the subsets lack (in a name or bio) show in the system's Japanese font. Kana and the interface are always in the brand faces.
- **Also:** an animation inside an SVG runs on the main thread in Chrome, so the mascot's paw and the falling petals now animate HTML layers. The landing's decorative page previews mount only near the screen. The chain client library loads on the first chain read.

## ADR-25: the supporter reads are a stable public interface

- **Decided:** 2026-12-09, building F25 (6.3).
- **Choice:** `IsSupporter(page, fan string) bool`, `Support(page, fan string) (count int, totalUgnot int64, firstHeight int64)` and `SupportedPages(fan string) []string` keep their names, signatures and meaning in every future hub version. The PRD's `SealsOf` is `SupportedPages` (it already existed in hub v2 with that name; renaming it would break the stability this ADR promises). Documented for other projects in `docs/INTEGRATE.md`, with `r/nym-noren001/perks/v0` as the worked example.
- **Why:** the retention prize counts other projects importing ours. An import is only worth making if it keeps working, and gno.land paths are immutable, so the promise is about the next path, not the current one.

## ADR-26: shared page logic checks the live caller itself

- **Decided:** 2026-12-09, fixing audit finding Y2 (7.1).
- **Choice:** `gno.land/p/nym-noren001/page/v1`. `Set` and `Publish` take the home realm's live `cur` (`pg.Set(0, cur, key, value)`), check `rlm.IsCurrent()`, and take the caller from `rlm.Previous()`, following `p/moul/authz`. The home template moves to v1. Pages already deployed on v0 keep working (v0 is safe while the realm keeps its `Page` unexported and passes its verified caller, which every Noren home does); the editor treats them as an older template and moves them onto v1 at their next publish.
- **Why:** v0 trusted an address its importer supplied, so any template fork that exposed the `Page`, or forwarded an unchecked address, would have let anyone edit the page. The package now cannot be misused that way, whoever imports it.
- **Also (Y1):** `perks/v1` shows a corner 30 notes at a time and reads `SupportedPages` only on one supporter's own view, so a render costs the same however many supporters post. `perks/v0` stays deployed as it was.

## ADR-27: hub v3 protects the wish wall and sends paid links through the site

- **Decided:** 2026-12-10, fixing audit finding Y3 and the audit's open questions (7.1).
- **Problem:** hanging a wish costs only gas, the cooldown is per wallet, and the wall keeps the newest 100. About 100 fresh wallets could push every unpinned real wish off a page in a few minutes. Worse, the wallet whose wish drops the oldest chunk is refunded that chunk's storage deposit (`gno.land/pkg/sdk/vm/keeper.go`, `receiver := caller`), so a flood is close to free. Separately, gnoweb showed each paid link as a bare `Unlock` transaction, which skips the site's check that the owner's link address was stored; a buyer there could pay for a link that cannot be delivered.
- **Choice:** `gno.land/r/nym-noren001/hub/v3`, the v2 code with three changes:
  - Wallets that do not support a page share a budget of 10 wishes per 100 blocks (about 7 minutes) on that page; supporters are not counted. Flushing a wall now takes over an hour of wishes from many wallets, or real tips paid to the owner.
  - `SetEmaWall(supportersOnly bool)`: the owner can close the wall to non-supporters, read back as `PageView.EmaSupportersOnly` (appended after the v2 fields) and shown on the page.
  - gnoweb's paid-link button opens `<site>/<page>?unlock=<id>`, where the site checks the link before the buyer signs. The admin sets the site with `SetSite` (https, no trailing slash); until it is set, gnoweb only names the link. Funds and every other rule are unchanged.
- **Kept the open wall as the default:** a free wish is how a new fan first says hello, so closing it by default would cost the product its easiest first step. The shared budget bounds the abuse without asking anything of genuine visitors.
- **Migration:** paths are immutable, so v3 is a new hub. v2 stays deployed and keeps working; anything held there (an open goal's pledges) stays refundable or withdrawable on v2. The app, the home template and the example realm (`perks/v2`) move to v3, and ADR-25's reads keep their names and meaning. On onyx, Noren's own test pages are reopened on v3.
- **Rejected:** a per-page cap that also counts supporters (it would silence real fans during a busy moment); a deposit per wish (adds a payment to the free entry point); making every wish cost a tip (the same).

## ADR-28: a page carries its settings to a new hub at its next publish

- **Decided:** 2026-12-10, while moving the journeys to hub v3 (7.3).
- **Problem:** a page that lives only on an earlier hub was reopened on the new one with the editor's defaults: its unit, price, thank-you note, wishlist and paid links would be lost, and the app showed visitors no way to support it until the owner published.
- **Choice:** the app knows the earlier hub versions (`NEXT_PUBLIC_PREVIOUS_HUB_PATHS`, unset means `hub/v2`; set empty on a fresh chain). When the owner's page is not on the current hub, the editor reads it from the newest earlier hub, fills the tip settings from it, and the same single signature sends `SetWishes` and one `SetPaidLink` per link (same id and hash) after the move. The editor says what comes along and what stays: supporters' history stays recorded on the earlier hub, and a goal still holding GNOT settles there (with a link to it). A paid link keeps its hash, so its sealed address on the server still matches, and an unlock a fan paid for on the earlier hub still opens it (`hasUnlocked` checks the earlier hub when that hub held the very same link). Public pages that are not moved yet, or that have a goal still settling on the earlier hub, say so and link to it.
- **Why:** hub paths are immutable, so every hub version will need this; doing it once, generally, means owners never lose their setup and buyers never lose what they paid for.
- **Not carried, by design:** supporters, seals and goal escrow are on-chain records of payments made to the earlier hub; copying them would mean the new hub trusting data it did not see happen.
- **Counting supporters:** public figures (the page, the share card, gnoweb) show the current hub's own count, the number anyone can read on chain. Studio, the owner's view, counts supporters across every hub the page has lived on, from the indexer, each hub checked against its own totals.

## ADR-29: the web review's findings, and what the wallet cannot do yet

- **Decided:** 2026-12-10, closing the independent web review (7.1b).
- **Fixed:** the rate limiter counts each client before the shared budget, with a separate budget for fans' unlocks (S-26); empty settings count as unset and production refuses to start without a site origin, proxy hops or a sound key (S-27); a set-link signature covers the address's hash; the server no longer keeps paid-link salts; photos and unlocked links are re-checked in the browser; images are limited to the three photo hosts; HSTS; the unlocked address is kept in memory, not browser storage; the photo cache is capped by size and age; the session-key storage note is corrected.
- **Kept, with the reason:** `script-src 'unsafe-inline'`. Next's prerendered shells (Cache Components) are built without a request, so they cannot carry a nonce; the guide says nonces need dynamic rendering for the whole page. Making every page dynamic would cost the speed work of 6.2 for a second line of defence, while the first line (no HTML sinks for chain or user text) is in place and reviewed.
- **Accepted, with limits (S-25):** Adena 1.23.1 does not put the requesting website into a signature, so a challenge relayed by a look-alike site cannot be told apart. Its reach is limited (single use, five minutes, set-link bound to the address, old alert channels told), and the server already enforces the website whenever a wallet records it, which Adena's next release does.

## ADR-30: the supporters' corner keeps every page's notes in one tree

- **Decided:** 2026-12-10, found in journey J14 (7.3).
- **Problem:** `perks/v2` gave each page its own tree, created by the page's first note. Measured on onyx: that first note locked 11,478 bytes, 1.15 GNOT, from the supporter who posted it (tx `254c5cfa5e2c7195…`). A supporter holding 0.55 GNOT could not post at all; Adena showed only "Insufficient Fees" and a storage deposit of 0.
- **Choice:** `perks/v3`: one tree for all notes, keyed `<page>/<fan>`, and a count per page. A corner is read with a cursor (`<page>/after/<fan>`) over its key range, so a view reads only the notes it shows. Measured on onyx: the realm's very first note created the shared tree's first node once (10,732 bytes, paid by Noren's own test key, `2f047a3a63da0648…`); a supporter's note after that locked 1,336 bytes, 0.13 GNOT (`3215f6fe51e1e479…`).
- **Why:** an example other projects copy should not teach a pattern where the first user of each page pays for a data structure. `perks/v0` to `v2` stay deployed; the guide and the dev chain point to `v3`.

## ADR-31: link groups, archive, social links and real layouts in noren/v1 and page/v2

- **Decided:** 2026-12-10, from the final audit (A1, A2, A4, A6).
- **Problem:** the audit against PRD F2, F3, F6 and F15 found four gaps. Links could not be edited in place, grouped or archived. The header had no social icons. The five "templates" were five colour palettes over one arrangement, not layouts built from gnoweb blocks. And no realm could read a page's card: `Card()` lived on `page.Page`, which the home realm never exported.
- **Choice:**
  - `p/nym-noren001/noren/v1` adds a group and an archived flag to each link, a social slot and a layout slot.
    - A link is stored as `label\turl`, the v0 form, or `label\turl\tgroup\tflags`. Old pages decode unchanged.
    - A social link is a kind and a URL, and the URL must be on that kind's site (or a subdomain), so a GitHub logo always leads to GitHub. Mastodon and Website take any host. There are at most 8.
    - The five layouts (stack, cards, grid, split, minimal) are drawn from `<gno-columns>`, `<gno-frame>` and `<gno-button>`, so gnoweb shows them, not only the app.
  - `p/nym-noren001/page/v2` stores the two new fields. `Publish` and `Fields` take and return 7 values.
  - The home template imports page/v2 and exports `Card()`.
  - Existing pages move over with the template upgrade they already use: the editor redeploys the home with its current content (ADR-19).
- **Logos:** gnoweb's icon set has no brand logos, so the logos are SVG paths from Simple Icons (CC0-1.0). Each sits on a white rounded square, so dark logos stay visible in gnoweb's dark theme. `scripts/gen-social-icons.mjs` writes the same table into the realm and the app, so the two cannot drift. Brand marks belong to their owners and are used only to link to the owner's own profile.
- **Why not a hub-side card or more slots in page/v1:** a page's content belongs in its own realm (ADR-5), and page/v1 is immutable. A new version keeps every existing page working until its owner next publishes.

## ADR-32: Discover caches each page's details and draws the street in steps

- **Decided:** 2026-12-10, from the final audit (A14).
- **Problem:** Discover's one-minute refresh re-read every listed page's gno.land name, home realm and hub view. The work grew with the number of pages, every minute, even when nothing had changed. It also drew every card at once.
- **Choice:**
  - The street listing and its counts (one `Street` read per 50 pages) still refresh every minute.
  - A page's name and home content are cached per page for ten minutes.
  - A goal's progress is cached per page for a minute, and only pages with a goal are read.
  - The street shows 48 shop fronts, with "Show more" for the rest. Search and sort still cover every listed page.
- **Measured:** on the dev server against onyx, the first load of /discover took 4.1 s and the next 0.9 s from cache, with no console errors.
- **Limit, stated:** the hub's `Street` read is paged at 50 and `getWholeStreet` stops after 40 pages, so 2,000 listed pages. Beyond that, the street needs server-side search over an index, which belongs with the hosting work.

## ADR-33: hub v4, from the realm audit of 2026-12-10

- **Decided:** 2026-12-10, from the independent gno-auditor pass (A9: no red findings, five yellow findings and three open questions), audit items A6, A7 and A8, and a test showing that home realms cannot be imported.
- **Choice:** one new version of the shared packages carries every fix, so pages move once:
  - **The card moves to the hub.** Home realms are `private = true`, which makes them unimportable. A realm importing one fails the type check (tried on gnodev). The hub stores each page's card (`SetCard`, owner only, checked with noren/v2) and serves it as `hub.Card(page)` and at `card/<address>` on gnoweb. The editor sends `SetCard` with a claim, a move and any publish that changes the header. A quick edit is not used then, because its key reaches only the home realm.
  - **Site address (Y2, A8):** `ProposeSite` → about two days, shown on every page with paid links → `ApplySite`, which anyone can call. `ClearSite` takes effect at once, because removing the address only hides the buttons. Set-once was rejected: if the domain lapsed or were hijacked, it would lock every button onto a bad address until a new hub shipped.
  - **Admin role:** `ProposeAdmin` then `AcceptAdmin`, so a mistyped address never locks the hub.
  - **Open ema wall (Y1):** each wallet that does not support the page can hang one wish per window. One wallet can no longer use up the shared budget.
  - **Math (Y3):** noren/v2 escapes `$` after `sanitize.InlineText`, so text like "$GNOT/$ATOM" cannot render as math. The hub, page/v3 and perks/v4 all draw through it.
  - **Unclaimed goals (Y5):** a goal that reached its target becomes refundable 590,000 blocks (about 30 days) after its deadline if the owner never withdrew it. Pledges are never stuck behind a lost key.
  - **Closed goals on gnoweb (A7):** no countdown, and a take-back button only while pledges are held.
  - **Continuity:** `IsSupporter`, `Support` and `SupportedPages` (and so seals and the wall's supporter exemption) also count hub v3, which v4 imports. Supporters from v2 count only through v3, which never counted them (ADR-28).
  - **Home edits refuse coins** (page/v3), so coins attached by mistake cannot be stranded in a page's realm.
  - **Card links:** noren/v2's `Card` takes a handle (a name or address) and builds the `/u/` link itself, so an importer cannot pass a path that leaves `/u/`.
- **Owner key rotation (Y4):** documented, not built. A home realm is private, so whoever controls its namespace re-uploads it with a new owner. The hub page stays keyed to the old address, because a page is its owner's address.
- **Cost now:** the card adds its storage to a claim. Measured: the first `SetCard` for Noren's page stored 1,093 bytes (tx `ac2c2c56…`), and setting it again unchanged stored nothing (`82c574e9…`). Opening a page now costs about 1.6 GNOT with a new name and about 1.3 GNOT with a name the wallet owns. The landing page, nav, PRD F1 and J1 now quote these figures, which come from `app/src/lib/costs.ts`.
- **Live on onyx:** noren/v2 `558ec566…`, page/v3 `2df49e65…`, hub/v4 `ed3346d4…`, perks/v4 `7df2f085…`, and Noren's home on the new template `2ba26abd…`. Noren moved with its owner key; Fan Test moved through the editor and Adena in one signature (journey jv4). Hostile inputs: 42 of 42 refused on v4.

## ADR-34: a page chooses which hub blocks it shows

- **Decided:** 2026-12-10, from the prototype parity check (A16).
- **Problem:** the prototype's editor opens with "What will your page do?" (raise for a goal, wishlist, guestbook, just links + tips) and a "Fine-tune blocks" drawer that switches each hub block on or off: goal bar, wishlist, recent supporters, seals, reactions, ema wall. "Hidden blocks keep their data." The app had no such step.
- **Choice:**
  - Each home realm keeps the owner's choice, `hide`, and filters the hub's markdown with `p/nym-noren001/blocks/v0`, so gnoweb shows the same page as the app. The choice is set by the owner with `SetBlocks` (refuses coins and checks `cur.IsCurrent()`) and is baked into the template on a claim or a move.
  - Paid links and tips are always shown.
  - Filtering works on hub v4's markdown, whose shape is fixed for the deployed version. Each block starts with its own heading, and user text is escaped, so it cannot start a heading.
  - The editor's first step has the prototype's four choices and six switches, and the preview follows them.
- **Why not in the hub:** what a page shows is the owner's presentation, which belongs in the owner's own realm (ADR-5). A hub change would also have moved every page to a new hub again.
- **Live on onyx:** blocks/v0 `1e3c9b58…`; Noren's home on the template `89d9aa88…`. Journey jv5: Account 1 hid reactions and the ema wall through Adena (a move onto the template), then showed reactions again (`SetBlocks` only). The realm, gnoweb and the app agreed each time.

## ADR-35: quick edits keep working for the header; the card follows with one approval

- **Decided:** 2026-12-10, found by re-running journey J2b after hub v4.
- **Problems:**
  - **Card change blocked quick edits.** Since ADR-33 a publish that changes the card (name, bio, photo, curtain, social links) also calls the hub's `SetCard`. The quick-edit key is limited to the home realm (ADR-10), so the editor sent every such edit through Adena, and quick edits stopped working for the most common changes.
  - **A race turning quick edits on.** Adena returns once the session transaction is sent. The editor read the chain at once, found no session yet, decided the key was gone, and deleted it from the browser.
- **Considered:** an allowed path is a whole realm (`vm/exec:<path>`, gno.land/pkg/gnoland/allow_paths.go), not one function. Letting the key reach the hub would let it call `Tip` and send GNOT, breaking the promise that it only pays fees.
- **Choice:**
  - A quick edit publishes the page with no wallet window, as before.
  - When the card also changed, the done screen says the card still shows the previous header and offers "Update my card", one Adena approval for `SetCard`.
  - Turning quick edits on (and switching them off) now waits until the chain shows the change before the editor checks it.
- **Proof:** journey J2b, run twice on onyx (once from quick edits on, once from off): turned on, a bio change published with no Adena window and read back, the card updated in one approval and read back from `hub.Card`, switched off. No console errors.

## ADR-36: an unknown page answers 200 with noindex while it streams

- **Decided:** 2026-12-10, from QA discovery (D-1).
- **Finding:** `/nym-doesnotexist999` answers HTTP 200 with "No page by that name yet" and `<meta name="robots" content="noindex">`. The generic 404 (`/no/such/route`) answers 404.
- **Why:** a page route sends its static shell (nav and loading state, `[handle]/loading.tsx`) before the chain read decides whether the page exists. Once streaming has started the status is committed, so `notFound()` can only add `noindex`. This is how Next documents it. A true 404 would mean holding every page's first byte until two chain reads finish. Every real visitor would then see a blank screen for about a second instead of "Opening the curtain…".
- **Choice:** keep streaming. Crawlers do not index the page (`noindex`), and visitors see an honest not-found page. Also from discovery: the generic 404 page now has the title "Page not found" (D-2), and a page whose name already carries the brand is not titled "Noren 暖簾 · Noren 暖簾" (D-3).

## ADR-37: blocks/v1, and what the second final audit found

- **Decided:** 2026-12-10, from the independent final audit (7.4, second run).
- **Bug:** blocks/v0 treated the reaction buttons as part of the supporters section, because they sit under its heading. Hiding "Recent supporters" therefore hid reactions too on gno.land, while the app hid them separately. `p/nym-noren001/blocks/v1` treats the reaction line as its own block (tested both ways), and the home template imports it. blocks/v0 stays deployed; pages move to v1 with their next publish.
- **Also fixed from the same audit:**
  - The README called Discord alerts "Working" although no ping has reached a real channel (now stated).
  - The README called a first tip about 60 bytes, the size of one packed record. A first tip measures 627–1,105 bytes.
  - J3 quoted ≈ 0.01 GNOT for a tip. It is about 0.02 GNOT in fees, plus about 0.1 GNOT deposit on a fan's first tip, as the landing says.
  - Stale versions and statuses in app/README, ARCHITECTURE, PRD, SECURITY, USER-JOURNEYS, internal notes and the editor's comment.
  - Links to files outside the repository, or internal ones, in GOAL.md and DECISIONS.md.
  - Missing evidence for the prototype match, the hub v4 move, hidden blocks and quick edits, now in docs/evidence.
  - Proxy realms on the wall and reactions, now S-28.
- **Showcase:** Fan Test's page carries test content written by the journeys (a timestamped bio, `example.com` links, and a GitHub avatar that belongs to someone else). It is reset to clean content when the QA run ends, because the journeys write to it.

## ADR-38: hub/v5, the contract fixes from the 2026-12-11 audit

- **Decided:** 2026-12-11, from the full product audit (findings HUB-1 to HUB-4, TX-1, FEAT-6, FEAT-7, FEAT-13, FEAT-15).
- **Choice:** `r/nym-noren001/hub/v5`, deployed on onyx in tx `1e21a37b…` at height 1,775,207 (live at once; `Totals()` read back). It reads supporters and seals from hub/v4, which reads hub/v3, so nobody loses a seal. What changed:
  - **Support means money the page kept (HUB-1).** A pledge record now keeps how many payments made it. A refund takes exactly those back out of the fan's support record, and a fan who paid nothing else loses the record, the seal and the supporters-only wall. Before, a pledge taken back still counted forever.
  - **A pledge names its goal (TX-1).** `Pledge(page, goalID, message)` refuses a goal that is no longer the page's open goal, so a pledge signed against one goal can never land on a replacement. gnoweb's pledge button fills the goal number in.
  - **Earlier goals stay refundable in plain sight (HUB-2).** When the owner opens a new goal while an old one still holds pledges, the old one stays listed (`GetPage.Settling`, a refund line on gnoweb, an "earlier goal" box with its refund button in the app). The list keeps the newest 10; older ones stay refundable by number, so backers who never come back cannot stop the owner opening goals.
  - **Goals live in a tree (FEAT-7)**, not a list that grew on every page, and `HasGoal` on the street means a goal that still takes pledges (FEAT-15).
  - **Running totals (FEAT-6).** `Totals()` returns pages, GNOT sent to owners, pledges held, supports and wishes, kept as payments happen. The landing adds what earlier hubs hold and counts a page open on several hubs once.
  - **The wishlist fills from tips only (FEAT-13)**, not from paid-link sales.
  - **`CancelSite` (HUB-3)** withdraws a proposed site address without taking the live one down, and **the wish cooldown is a per-wallet record (HUB-4)** instead of a scan of the newest wishes, which a busy wall could push out of reach.
  - **Render:** plurals, "about N days left (blocks)", a percentage beside each bar, "tipped / pledged / unlocked" in recent support, and a link to the page on the Noren site once the site is set.
- **Tests:** 34 hub tests (8 new, one per fix, plus the bounded settling list); the official audit harness, 10 rules, no hits. App: 165 tests; the live-chain integration tests pass on gnodev with hub/v5.
- **Live, with real Adena on onyx:** Account 1 and Account 2 moved from hub/v4 to v5 in one signature each (settings, wishlist, both paid links with the same ids and hashes, home realm now importing hub/v5, gnoweb and the app reading v5). J4b (15 of 15): a pledge named its goal in Adena; the owner cancelled and opened a second goal while the first held 1 GNOT; gnoweb and the app listed the first with its refund; the backer took it back (50,477,179 → 51,471,750 ugnot), the list emptied, and the backer was no longer a supporter and lost the seal.
- **Known, not fixed in v5:** a page that moves hubs restarts its supporter count and recent support on the new hub (ADR-28). The owner is told before the move, but a fan reading gno.land sees "0 supporters so far · Be the first" on a page that has supporters on the earlier hub. Tracked in BUILD-STATUS.

## ADR-39: every deposit cap leaves room for the storage index to grow

- **Decided:** 2026-12-11, from J4b on hub/v5: starting a page's first goal stored 6,204 bytes while the app capped the deposit at 0.5 GNOT (5,000 bytes), so the transaction failed, and would have failed the same way on every retry.
- **Measured on onyx (hub/v5, agent keys):** SetGoal 6,229 bytes the first time (`97f43761…`), 1,935 later (`7ca7b2b7…`); a first pledge to a goal 6,113 (`bc4b6fcb…`), another backer's 576 (`54ac6838…`); a page's first wish 5,523 (`a856f546…`), a later wallet's 150 (`14937fe7…`); OpenPage 3,534 (`b0c10480…`); a first tip 628, a repeat 62; a first reaction 491; SetWishes (2) 1,370; SetPaidLink 1,061; Unlock 694; the first SetCard 1,055; a refund frees 166 (`79778be9…`). The hub keeps records in B+ trees, and an insert that starts a new tree node stores several KB at once.
- **Choice:** costs.ts gains `indexGrowth` (7,000 bytes). Every per-message deposit cap is twice the estimate plus that room, every balance check uses the worst case, and every "at most" figure includes it. The tip and pledge sheets say what a write usually costs and what it costs at most. A cap only bounds the charge; the chain takes what is really stored. Gas budgets for SetGoal and OpenPage rose to 18M after the v5 measurements.
- **Why not one tree entry per record:** ADR-9 measured 2,090 bytes per new fan that way, every time. Packed buckets cost 60 to 600 bytes almost always, and a few KB on the rare write that grows the index.

## ADR-40: hub/v6, a page that moves keeps what its visitors see

- **Decided:** 2026-12-11, from the v4→v5 move journey: after the move, gno.land showed Fan Test as "0 supporters so far · Be the first to buy a matcha" with an empty wall, although it had 3 supporters and two wishes on hub/v4. The owner had been told (ADR-28), but every visitor was shown something untrue.
- **Choice:** `r/nym-noren001/hub/v6`. When a page opens on it for the first time, `OpenPage` reads the page on hub/v5 and hub/v4 and keeps:
  - the supporter count: the larger of the two hubs' counts, which has nobody in it twice. A later supporter adds one only if no earlier hub knew them before the move (their first payment there is older than the page's opening here), and a refund takes one away only if it added one;
  - the newest 10 recent payments, newest first, with their messages as stored;
  - the newest visible wishes, one chunk of 20 at most, with the newest 3 pinned ones among them and still pinned, renumbered from 1, so the owner moderates them like any other wish.
  Reactions restart, because the earlier hubs do not say which wallet reacted and a carried count could not stop the same wallet reacting twice. Money and goals stay where they were paid (ADR-28).
- **App:** the move note says what comes along; the cost estimate counts the carried bytes exactly as the hub chooses them (`carriedBytes`); the landing's earlier-hub sums read `Totals()` from hub/v5 and later.
- **Tests:** hub/v6 passes every hub/v5 test plus three carry tests (a page with supporters, recent tips, a pinned and a hidden wish on hub/v4 opens on v6 and reads the same; a pre-move supporter is not counted twice; a new backer adds one and their refund takes it away; a fan who first pays the old hub after the move counts; a fresh page carries nothing). The official audit harness on hub/v6 and perks/v6: 20 records, no hits.

## ADR-41: gas budgets for hub/v6, and a mainnet hub starts with no earlier hubs

- **Decided:** 2026-12-11, from measuring hub/v6 on onyx with agent keys: a first tip used 30.8M gas (`d97a7543…`) against a 32M budget, a first pledge with a message 38.4M (`5a7c666d…`) against 38M, a first unlock 35.8M (`29d9f3e7…`) against 32M, a visitor's wish 28.9M (`64bfb701…`), a refund 22.7M (`9d81835f…`), and OpenPage for a page moving from hub/v5 37.1M (`60cdd08d…`) against 18M. Sent from the app with the old budgets, a first pledge, a first unlock and a move would have run out of gas.
- **Why it costs more:** for a new supporter, hub/v6 asks hub/v5 whether they already were one, and hub/v5 asks hub/v4, which asks hub/v3. Each step loads another realm's code. A moving page's OpenPage also reads the page on the earlier hubs.
- **Choice:** budgets at about 1.4 times the measurement: Tip 45M, Pledge 55M, Unlock 50M, HangEma 42M, Refund 32M, OpenPage 55M. The fee is what the budget says, so a tip's network fee is at most about 0.045 GNOT; the landing's pricing row now says "up to ≈ 0.05 GNOT". `costs.test.ts` pins each measurement.
- **Not shipped as hub/v7:** skipping the lookups for pages that never moved would save the extra gas on testnet, but a page that lived only on hub/v3 (one does) would lose its supporters' status. On mainnet the lookups do not exist: the mainnet hub will be built with no earlier hubs to ask, so its first tip costs what hub/v5's did (about 16–18M).

## ADR-42: reactions are built into the hub

- **Decided:** 2026-12-11, closing R7 and audit finding FEAT-16 (recorded late: the choice was made in Phase 1).
- **Choice:** four reactions per page (sakura, sparkle, matcha, party), each once per wallet, counted on the hub and stored as one packed record per (page, wallet) in the hub's buckets (ADR-9). A reaction is a direct call to the hub, so it counts toward the retention metric like every other fan action.
- **Why not `p/moul/reactions`:** it exists on mainnet but is not deployed on onyx (VALIDATION R7), its palette is a closed set of six emoji, and calls through it would land on another realm rather than Noren's.
- **Cost:** a first reaction on a page stores about 490 bytes; later ones flip a bit (ADR-39 measurements).

## ADR-43: noren/v3, page/v4 and perks/v7 close the low page findings

- **Decided:** 2026-12-11, closing audit findings PAGE-2 and PAGE-5 to PAGE-12. Packages are immutable, so each fix ships as a new version; the home template imports page/v4, and existing pages keep the version they were deployed with until their owner republishes (ADR-33).
- **noren/v3:**
  - PAGE-2: the footer says "Noren cannot change or remove it" instead of "no one can take it down", which was false: the namespace owner can redeploy.
  - PAGE-5: text refuses direction overrides and isolates (U+202A–202E, U+2066–2069), the zero-width space, the word joiner and the byte-order mark, and refuses a first character that shows nothing on its own (a joiner, a combining mark or a variation selector). The zero-width joiner and non-joiner stay allowed inside text, because emoji sequences and Persian, Hindi and other scripts need them. Links refuse all of these plus the joiners and direction marks.
  - PAGE-6: a link's host must be ASCII letters, digits, hyphens and dots with at least one dot, not an IP address, not localhost, with an optional port of 1–65535. A name in another script has to be written in its xn-- form, so a look-alike cannot pass for a known site. Links render in `sanitize.URL`'s form. **Not taken from the finding:** http:// stays allowed. A link is a navigation the visitor sees and chooses; refusing http would only stop people listing older sites.
  - PAGE-7: a brand logo on its own host refuses a path or query that hands the visitor on (`http:`, `//`, `%2f%2f`, `redirect`, `/away`, `/l.php`, `url=`). Mastodon runs on any server, so its logo now needs a profile address, `https://<server>/@name`, and nothing after the name. **Not taken from the finding:** a neutral icon for Mastodon. The profile shape is how the fediverse names an account, and a Mastodon user should see their own logo.
  - PAGE-9: an SVG photo is decoded and refused if it is not an `<svg>`, or holds scripts, event handlers, foreign content, iframes, external images, `<use>`, http references or `@import`. Its size was already bounded by MaxAvatarLen.
- **page/v4:**
  - PAGE-8: `SizedAvatar` drops a #fragment before adding the size, and keeps the photo as stored when the sized address would no longer pass the photo check, so a long valid photo is never swapped for Koban.
  - PAGE-10: `Set` on links and social reads what gnoweb's form sends: CRLF line endings, and " | " between fields (a text box cannot type a tab). The edit form explains both formats.
- **perks/v7:**
  - PAGE-11: `Hide(fan)` takes a note down from the caller's own corner. Only the corner's page can hide its notes.
  - PAGE-12: a note stores its writer's tier when written, so a corner view reads no hub records (each lookup crossed up to five hub versions). A supporter's own view reads the tier live, and posting again brings a note's tier up to date.
- **App:** `checkLine`, `checkUrl`, `checkAvatar` and `checkSocial` mirror every new rule, so the editor and the fan sheets refuse what the realm would refuse before Adena opens. `validate-v3.test.ts` runs the same cases as the Gno tests.
- **Tests:** noren/v3, page/v4, perks/v7 and the home template pass `gno test` and `gno lint`, on develop and on onyx's v1.8.0-rc.1. The audit harness reports no hits except the home template's deploy check (`unsafe.OriginCaller` in init), which `scripts/check.py` lists as a documented exception: init has no `cur` realm and no realm can call it, it runs once in the owner's own deploy, and it grants nothing.
- **Live on onyx (2026-12-11):** noren/v3 `1d731084…` (height 1,779,950), page/v4 `901ce2c0…` (1,779,966), perks/v7 `0ed0f021…` (1,779,980), each read back after the approver enabled it. Read on chain: noren/v3 refuses `http://localhost`, a Cyrillic look-alike host, a direction override and a YouTube redirect, and accepts a plain link, an emoji with a joiner and a Mastodon profile; page/v4 turns the form's " | " lines into stored links and sizes a GitHub photo after dropping its fragment. perks/v7: a supporter posted (`e061148e…`), another wallet's Hide was refused, the owner's Hide (`80214b91…`) took it down. Noren's home redeployed on page/v4 (`e828c764…`) with its content unchanged; Fan Test's home moved to page/v4 through the editor (journey jv5), and a brand-new wallet opened a page on page/v4 (journey J11/J1), so the deploy check passes for real owners.

## ADR-44: a page that lived on hubs before v6 can show fewer supporters than it has

- **Found:** 2026-12-11, by the Studio journey. Fan Test has 4 supporters across hubs v2 to v6 (its CSV lists all four, each with money kept), but hub/v6 shows 3. hub/v6 started the page's count from the larger of hub/v5's and hub/v4's counts (ADR-40). That is only right if each earlier count already covered the hubs before it, and before v6 none did: each hub counted the supporters it saw itself. hub/v5 counted 2 and hub/v4 counted 3, and one supporter was on only one of them.
- **Both showcase pages are affected:** Noren shows 2 supporters and has 4; Fan Test shows 3 and has 4 (the server's history across hubs v2 to v6, checked against each hub's totals, 2026-12-11).
- **On chain:** hub/v6 is immutable and has no way to change a count, on purpose: an admin-adjustable count would be a number fans could not trust. The fix that keeps that trust is a hub/v7 where anyone may submit a page's earlier supporters and the hub checks each one against the earlier hubs before counting it (verified, so it can only make the count exact, never inflate it). Its cost: one more hub version on testnet, every page moving again with its owner's approval, perks redeployed for the new hub, and every journey run again. That trade-off is with the owner (HUMAN.md H-14); until he decides, the count stays a lower bound on testnet.
- **Why it does not recur:** from hub/v6 a count is the whole union: the carried start plus every new supporter no earlier hub knew. A later hub that starts from v6's count is exact. The mainnet hub starts with no earlier hubs (ADR-41), so its counts are exact from the first tip.
- **App:** Studio now counts supporters from the history itself (everyone who paid and kept it paid, across every hub) instead of copying the page's count. When the page shows fewer, Studio says so under the number: "Your page shows 3: it started from an older Noren version, which counted supporters per version." A page count above the history's is flagged as a mismatch, because it means the history is missing someone. This replaces the earlier rule that skipped the supporter check on hub/v6, which had hidden this.
- **Tests:** `history.test.ts` covers both cases (a page starting from a smaller count, and a page counting more than its history).
## ADR-45: a phone hands the page to a computer

- **Decided:** 2026-12-11, closing audit findings UXC-8, UXC-14 and UXC-19.
- **Why:** Adena, the only wallet Noren signs with, is a browser extension for desktop Chrome, Brave and Firefox. Its own documentation (docs.adena.app, read 2026-12-11) lists the phone app as "Soon available on both iOS and Android". A phone visitor was told to install an extension their browser cannot run.
- **Choice:**
  - On a phone or tablet with no wallet, the editor, the fan sheets and Studio say that Adena runs as a browser extension on a computer, and offer "Send to my computer": the phone's own share sheet, or a copied link where sharing is not offered.
  - From the editor, the link carries the draft in its fragment, which browsers never send to a server, so nothing is stored anywhere. The computer reads it back field by field as untrusted input (types, known keys, bounded lengths), offers "A draft sent from another device", and validates it like any draft before publishing.
  - On a narrow screen the editor comes before the preview (it used to fill the first screen), with a "See the preview" pill that steps aside while the preview is in view.
  - The menu leads with "Supporter seals"; Japanese stays as the accent it is everywhere else.
- **If Adena ships a phone app with an in-app browser,** it will inject `window.adena`, the wallet will no longer be "missing", and these messages will not show.
- **Tests:** `draft-link.test.ts` (round trip with every kind of text, a full page under 8,000 characters, broken and hostile fragments, phone and computer user agents). An emulated iPhone 13 on the production build: the editor's note and button, a copied link of 347 characters, the computer offering and restoring "Hana from my phone" and cleaning its address, Studio and the tip sheet's phone wording, no horizontal overflow at 390 and 1440 px, no console errors.

## ADR-46: three defects found by the rerun journeys

- **Found:** 2026-12-11, rerunning every journey that failed during the testnet outage, with a brand-new wallet for J11.
- **A new creator could not open a page.** Audit batch 1 (`1dc099e`) made publishing wait until the editor had read the wallet's page from the chain, so it could never overwrite a page it had not read. For a wallet with no page at all, the read returned early without marking itself done, so the button stayed on "Reading your page…". The journeys that verified batch 1 all used wallets that already had pages. Fixed: every path of the read marks it done. Proven by J11/J1 with a new wallet: tip, name registered, home deployed on page/v4 and page opened in one approval, the seal shown on the new page.
- **A fan without a page was told "The seal is on your page now."** The sheet assumed a page until the lookup returned, and kept assuming it if the lookup failed. Now it says nothing until the chain answers, then the right line, and claims neither if the lookup fails (`seal-prompt.test.ts`).
- **The browser's second RPC node was blocked** by the content security policy, which listed only the first. It now lists every node the app rotates through.
