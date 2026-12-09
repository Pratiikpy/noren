# Noren: security

> Status: **v0.2, 2026-12-09**, checked against the Phase 0 tests (T-2, T-7, T-8, T-9, T-15). This is the threat model every realm and service is reviewed against (GOAL.md, loop step 5). It is checked with the `gno-audit` skill, `gno/misc/audit-pattern-harness`, `gno/docs/resources/gno-security-guide.md` and `gno-ai-contract-review.md`. Finalized when Phase 0 exits.

## 1. What we protect

| Asset | Where | Worst case |
|---|---|---|
| Pledged GNOT | Hub escrow | Stolen, or stuck forever |
| Tips and unlock payments in flight | Hub, within one tx | Sent to the wrong address or kept by the hub |
| A page's integrity | Home realm slots, hub page record | Someone else edits or impersonates a page |
| Paid-link URLs | Unlock service | Read without paying |
| Session keys | The owner's browser | Used to spend, or to touch another realm |
| Visitors | Every rendered page | Tricked by planted buttons, forms or links |
| Alert targets | Alert worker | Leaked chat IDs, or spam sent in Noren's name |

## 2. Threats and controls

| # | Threat | Control | Proven by |
|---|---|---|---|
| S-1 | A realm or a `MsgRun` script spends a fan's `OriginSend`, or calls `Tip` pretending to be a user | `cur.Previous().IsUserCall()` plus an exact amount check, on every paying function; never `IsUser()` | Filetests from a code realm and from `MsgRun`; harness |
| S-2 | A caller forges the page owner | Owner taken only from `cur.Previous().Address()` in the crossing entry point; home owner a constant in the generated source; no `unsafe` caller lookups beside `cur realm` | Filetests as a non-owner on every owner function |
| S-3 | Escrow bugs: double refund, withdraw before success, refund after success | Explicit goal state machine; pull refunds marked `Refunded` before sending; checked `int64` maths | Property-style filetests over every transition (T-8) |
| S-4 | Coins locked at the hub address | Every received coin is forwarded in the same tx (tips, unlocks) or tracked against a goal (pledges); a balance check compares the hub's balance with its records | Filetest invariant: hub balance = open escrow |
| S-5 | Hub admin abuse or a stolen admin key | The admin can only stop new goals and new paid links, and can never move coins | Read the code; a filetest proves admin calls cannot transfer |
| S-6 | Markdown injection: planted buttons, forms, links or mentions on a page | Every user string goes through `gno.land/p/nt/markdown/sanitize/v0` before `Render`; `$` escaped; lengths bounded | Filetests with hostile input (T-15) |
| S-7 | Storage griefing: flooding the ema wall or reactions | Bounds per page, a per-fan rate limit, the storage deposit paid by the caller, owner hide | Filetests; a flood run on onyx (T-13, T-15) |
| S-8 | Paid link read without paying | The URL never goes on chain (only a hash); the unlock service checks the hub's `unlocks` tree and a fresh signed challenge from the payer's address | Attack as a non-payer and with a replayed challenge (T-9) |
| S-9 | A session key spends or touches another realm, or is stolen | The session is created with `allow-paths` = the owner's home realm only, a 0.5 GNOT/day limit that fees, deposits and sends all count against, and an expiry; the key never leaves the browser; a strict CSP; every key on the account can be switched off from the editor (ADR-10, ADR-20) | Another path, a send above the limit and an expired key refused on chain (T-7); revoke and fallback driven with Adena on onyx (4.4); independent review, no critical findings |
| S-10 | A bug in a deployed hub | Versioned hub; old versions keep `Refund` and `Withdraw`; money is never migrated by code | v0 → v1 run with open pledges (T-19) |
| S-11 | Phishing in Noren's name | Noren never asks for a seed phrase or private key; every signature happens in Adena's own window | Copy review; the app has no key input |
| S-12 | Web app: XSS, leaked secrets, forged alert subscriptions | Strict content security policy; no secrets in the browser; alert and unlock requests are signed by the address they concern | Web security review in Phase 7 |
| S-13 | An `avl.Tree` or slice handed out by pointer and changed by another realm | Reads return values or strings, never pointers into state; a private home realm returns strings only | Harness; read every exported function |

| S-14 | Coins attached to a call that takes no payment stay in the hub forever | Every non-paying entrypoint calls `refuseCoins` and aborts when a wallet attached coins | `TestNonPayingCallsRefuseCoins` |
| S-15 | An owner funds their own failing goal from a second wallet to unlock backers' pledges | Cannot be prevented on chain; goals show backers and the largest pledge (ADR-14) | `TestGoalShowsBackers`; copy review |
| S-16 | Someone grows a victim's record bucket to make their refunds expensive | Buckets capped at 64 lines, spilling one level deeper (ADR-13) | `TestBucketsSpillAndStayBounded` |
| S-17 | A re-added paid link id lets old buyers in free; a guessed URL is confirmed from the public hash | Unlocks are keyed by a per-page link sequence; the hash covers a secret salt, the id and the URL | `TestReaddedPaidLinkStartsFresh` |
| S-18 | The share card is used to reach this server's network (SSRF) through an owner's photo URL | https and port 443 only; every address parsed to bytes, IPv4 inside IPv6 unwrapped, IPv6 limited to global unicast; names resolved by a lookup that refuses non-public answers and pins the socket to them; no redirects; 5 s for the whole request; 2 MB; PNG/JPEG by magic bytes; at most 2048×2048 from the header (ADR-23) | `safe-image.test.ts` (hex-mapped, NAT64, 6to4, compat forms as Node's URL produces them); independent review |
| S-19 | The share card is used to load the server, or to draw arbitrary text under Noren's name | Unknown handles get one fixed card; cards cached per page for 5 minutes; fonts shipped with the server; a read rate limit, over which the fixed card is served | Manual: `/zz-nobody-here/opengraph-image` gives the fixed card; independent review |
| S-20 | A fan's tip or wish text pings a Discord channel, dresses up a phishing link, or undoes the escaping | Fans' words are escaped per channel while each copy is built (no patching after); mentions off; link previews off (flags 4); Telegram copies are plain text with links broken | `alerts-format.test.ts` (`$&`, `<@id>`, masked links, `www.`) |
| S-21 | Someone changes another page's alerts, reads a webhook, or takes a Telegram link | Changes need the owner's single-use signed challenge, bound to the action and a hash of the exact change; webhooks sealed at rest and never returned; Telegram codes 96-bit, 10 minutes, single use, private chats only | Live: a bound save (`save-6ebedf3b…`); `alerts-worker.test.ts`; independent review. **Accepted:** the unauthenticated status read shows whether a page has Discord or Telegram connected (no secret; needed to show the panel without a signature) |
| S-22 | One busy page or client delays or blocks alerts and reads for everyone, or an alert is sent twice | Per-page share per delivery pass; each delivery claimed before sending; lease renewed between steps; separate rate-limit buckets for free reads and signed actions; dedupe per event, page and channel; the cursor moves only past fully read blocks | `alerts-worker.test.ts`, `indexer.test.ts` |
| S-23 | Many fresh wallets flood a page's wish wall and push every real wish off it, refunded the dropped chunks' deposits as they go | Hub v3: wallets that do not support the page share 10 wishes per 100 blocks on it; supporters and the owner are not counted; the owner can close the wall to non-supporters (`SetEmaWall`) (ADR-27) | `hub_test.gno` (`TestEmaWallResistsFloods`, `TestSupportersOnlyWall`); live: `scripts/wall.mjs`, 10 new wallets landed and the 11th refused, a supporter still wrote, the switch closed and reopened the wall |
| S-24 | A buyer pays on gnoweb for a paid link whose address the site never received | Hub v3 shows no payment button on gnoweb: the paid link opens the site (`?unlock=<id>`), which checks the link can be delivered before the buyer signs; the admin-set site must be https with no trailing slash | `hub_test.gno` (`TestPaidLinksUnlockOnTheSite`); `scripts/hostile.mjs` SetSite cases |

## 3. Review checklist per release

1. `gno test` and `gno lint` green, and the harness clean.
2. `gno-audit` run on every changed realm, with each finding fixed or explained in DECISIONS.md.
3. Every row in §2 touched by the change re-proven.
4. The hub's balance equals its open escrow on onyx after the release run (S-4).
