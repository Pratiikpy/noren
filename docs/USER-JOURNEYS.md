# Noren: user journeys

> Status: **v0.3, 2026-12-10**, costs from the measured table (`app/src/lib/costs.ts`). Every journey in the prototype, with its states and what each state tells the user. The quoted lines give the meaning; the exact wording lives in the app (`app/src`) and is the one that counts. Every feature's done checks in BUILD-STATUS.md are written from this file. Phase 0 exited on 2026-12-09; this document is current as of hub v4.

## States every journey shares

| State | What the user sees |
|---|---|
| No Adena | "No Adena yet? Get it (2 min)" with a link to adena.app, and a testnet faucet link |
| Adena locked or not connected | "Connect your wallet" with a Connect Adena button; "Noren never sees your keys" |
| Wrong network | Noren asks Adena to switch to the gno.land testnet (Onyx); a rejection shows "Switch to Onyx to continue" |
| Not enough GNOT | "Not enough GNOT: this needs X GNOT plus a tiny fee, and your wallet has Y." with a faucet link; the send button is disabled |
| Signature rejected | "Nothing was sent", and the user can try again; nothing half-done stays on chain |
| Tx failed on chain | The chain's reason in plain words, and no balance change shown |
| Waiting for the chain | "Confirm in Adena…", then a spinner until the tx is read back |
| Indexer behind | "Catching up with the chain"; the numbers come from the chain once it answers |
| Page not found | "No page by that name yet. Maybe it's yours to open?" with Open my page |

## Journeys

| # | Journey | Party | Steps and outcomes |
|---|---|---|---|
| J1 | **Claim a page** | New owner | Landing, claim field (letters only, `nym-` shown) → Make with an example filled in → pick a name (5–13 letters plus 3 digits; reserved prefixes and taken names rejected) or use the address → curtain and photo → about → tip unit and price → links, goal and wishlist → "Ready to open? One signature in Adena · ≈ 1.6 GNOT of network fee and storage deposit (1.3 with an owned name)" → steps: connect, switch network, register the name, approve the page, going live → "Your page is open", with the URL, QR, Copy link and See my page. Cancel at any step: "Nothing was sent" |
| J2 | **Edit a page** | Owner | Change anything → live preview → Publish changes. With a session key, there is no Adena pop-up. The progress ring counts steps the owner made their own |
| J3 | **Tip** | Fan | Page → Buy <name> a <unit> → connect if needed → ×1 / ×3 / ×5 or any amount → optional public message → "You send X GNOT to @owner now. Nothing recurring. Network fee ≈ 0.02 GNOT, plus a deposit of about 0.1 GNOT on a fan's first tip here" (the exact amount comes from Adena's estimate) → Confirm in Adena → seal stamped, the owner's thank-you note shown, Share my seal. The supporter shows in "Recent supporters" and the count rises |
| J4 | **Back a goal** | Fan, owner | Tip with "Count it toward <goal>" → held in escrow, shown on the progress bar. At the deadline: goal met → the owner sees Withdraw; missed → each backer sees "Take my GNOT back". The owner is never able to take a missed goal's money |
| J5 | **Wishlist** | Owner, fan | The owner lists items with costs; tips are credited to the wishlist in order of the list (exact rule settled with T-8); the bars show what support bought |
| J6 | **Unlock a paid link** | Fan | Tap a locked link → "Unlock <label>", price, wallet line → Confirm in Adena → "Unlocked!", Open link. The link stays open for that wallet on any device after signing a challenge (T-9) |
| J7 | **Hang an ema** | Fan, owner | Write a wish → Hang → it drops onto the wall, with "Each wish is a tiny on-chain transaction (about 0.03 GNOT; a page's first wish about 0.08; the exact amount shown by Adena before signing)". The owner can pin or hide it. Empty text: "Write a little wish first" |
| J8 | **React** | Fan | Tap a reaction → count rises, it highlights; a second tap: "One reaction per wallet: already counted" |
| J9 | **Discover** | Anyone | Sort by most loved, newest or almost at goal; search; a card opens that page; no match shows the not-found state |
| J10 | **Studio** | Owner | Supporters, last 30 days, all-time, goal progress, where money came from (30d, 90d, all), recent activity from the chain, CSV export, alert switches, the session key's scope and expiry, the share kit with QR |
| J11 | **Claim after tipping** (F24) | Fan without a page | After J3: "Your seal is waiting. Open your own page to show it" → J1 with the fan's address prefilled; the seal appears as soon as the page is live (T-20) |
| J12 | **Tip from gno.land itself** (F26) | Fan | On `gno.land/u/<name>`, the Tip link opens gnoweb's call page for the hub's `Tip` with the page prefilled → Adena signs → the same outcome as J3 (T-12) |
| J13 | **Share** | Owner | Copy link, QR, or the share card URL, which shows a rich preview and opens `gno.land/u/<name>` |
| J14 | **Use supporters elsewhere** (F25) | Another project's realm | It imports the hub's read functions, checks `IsSupporter(page, fan)`, and gives that fan a perk |
