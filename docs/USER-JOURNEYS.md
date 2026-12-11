# Noren: user journeys

> Status: **v0.4, 2026-12-11**, current as of hub/v5. Every journey with its states and what each state tells the user. Lines in quotes are the app's own words (checked against `app/src` on 2026-12-11); where no quote is given, the line describes what the user sees. Costs come from the measured table in `app/src/lib/costs.ts` (ADR-19, ADR-39). The done checks in BUILD-STATUS.md are written from this file.

## States every journey shares

| State | What the user sees |
|---|---|
| No Adena | "<action> needs the Adena wallet.", then three steps: "Install Adena", the gno.land wallet (about 2 minutes); "Get free test GNOT" from the faucet; come back and open it again |
| On a phone, no Adena | Adena is a browser extension for desktop browsers. "<action> needs the Adena wallet, which runs as a browser extension on a computer." with "Send to my computer" (the phone's share sheet, or a copied link). In the editor the link carries the draft; on the computer the editor offers "A draft sent from another device" with "Use this draft" or "Discard". On a phone the editor comes before the preview, and "See the preview" jumps to it |
| Adena not connected | A "Connect Adena" button inside the sheet or editor; cancelling the connection says "Connect Adena to continue." |
| Wrong network | "Adena is set to another network. When you send, Noren will ask it to switch to the gno.land testnet (Onyx)."; refusing the switch says "Switch Adena to the gno.land testnet (Onyx) to continue." |
| Another account | "Adena is on another account now. Switch Adena back to <address> and try again." |
| Not enough GNOT | "Not enough GNOT: this needs X GNOT with the network fee, and your wallet holds Y GNOT."; the send button is disabled and nothing reaches Adena |
| Signature rejected | "Nothing was sent. You cancelled in Adena." The user can try again; nothing half-done stays on chain |
| Transaction failed on chain | The chain's reason in plain words (for example, a write that needed more storage than estimated), and no balance change shown |
| Waiting | "Confirm in Adena…", then a wait until the transaction is read back from the chain; after 20 seconds the sheet says Adena has not answered and to check the wallet's activity before sending again |
| Chain not answering | The page says gno.land is not answering and offers to try again; nothing is shown as zero or empty |
| Indexer behind | Studio marks its history "index catching up"; totals come from the chain |
| Page not found | "No page by that name yet", with "Open my page" |

## Journeys

| # | Journey | Party | Steps and outcomes |
|---|---|---|---|
| J1 | **Claim a page** | New owner | Landing, claim field (`nym-` shown) → Make with an example page filled in → pick a name (5–13 letters plus 3 digits; reserved prefixes and taken names refused before Adena) or use the address → curtain, layout and photo → about → tip unit and price → links, goal and wishlist → "Ready to open?" with the cost (about 1.6 GNOT of network fee and storage deposit with a new name, 1.3 with one the wallet owns, and the upper bound) → one Adena window holds the name, the home realm, the hub page and its card → "Your page is open", with the URL, QR and copy. Cancel at any step: "Nothing was sent" |
| J2 | **Edit a page** | Owner | Change anything → live preview → "Publish your changes". A page on an earlier hub or template moves in the same signature, and the editor says what comes along (ADR-28). With quick edits on, a header change publishes with no Adena window (ADR-35) |
| J3 | **Tip** | Fan | Page → Buy <name> a <unit> → connect if needed → ×1, ×3, ×5 or any amount → optional public message → "You send X GNOT to <name> now. Nothing recurring." with what gno.land usually takes on top and "At most Y GNOT leaves your wallet." → Adena → the seal and the owner's thank-you note. The fan shows in recent support and the count rises |
| J4 | **Back a goal** | Fan, owner | "Back this goal" → amount → the pledge names its goal in Adena and is held by the hub, shown on the bar. Reached: the owner sees "Reached! You can withdraw it now". Missed or cancelled: backers see "This goal closed. Backers: take your pledge back" and "Take back X GNOT". An earlier goal that still holds pledges keeps its own box, "Backed this one? Take your pledge back", after a new goal opens. A pledge taken back no longer counts as support. The owner can never take a missed goal's money |
| J5 | **Wishlist** | Owner, fan | The owner lists up to 10 items with costs; tips received after the list was set fill the items in order (paid-link sales do not count, ADR-38); the bars show what support bought |
| J6 | **Unlock a paid link** | Fan | Tap a locked link → "Unlock <label>", the price and the wallet → the site first checks the link can be delivered → Adena → sign a one-time message → the real address opens. Coming back, the buyer is offered "Show my link"; a wallet that never paid is never shown the address (T-9) |
| J7 | **Hang an ema** | Fan, owner | Write a wish → Hang → it appears on the wall, read from the chain. Empty text: "Write a short wish first." The owner can pin, hide or show a wish and close the wall to non-supporters |
| J8 | **React** | Fan | Tap a reaction → the count rises and the button reads as pressed; a second tap: "You already reacted with that one." without opening Adena |
| J9 | **Discover** | Anyone | Sort by "Most loved", "Newest" or "Goals running"; search by name; a card opens that page; no match says so |
| J10 | **Studio** | Owner | Supporters, last 30 days, all-time, goal progress, where money came from, recent activity from every hub, CSV export, alert switches, quick edits with their scope and expiry, the share kit with QR |
| J11 | **Claim after tipping** (F24) | Fan without a page | After J3: "Your seal is waiting." with "Open my page" → J1 with the fan's wallet; the seal shows as soon as the page is live (T-20) |
| J12 | **Tip from gno.land itself** (F26) | Fan | On `gno.land/u/<name>`, the ×1 button opens gnoweb's call page for the hub's `Tip` with the page and amount filled in → Adena signs → the same outcome as J3 (T-12) |
| J13 | **Share** | Owner | Copy link, QR, or the share link `/s/<name>`, which gives previews a card image and sends people to the page |
| J14 | **Use supporters elsewhere** (F25) | Another project's realm | It imports the hub, checks `IsSupporter(page, fan)` or `Support(page, fan)`, and gives that fan a perk (worked example: `r/nym-noren001/perks/v5`) |
