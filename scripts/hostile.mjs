#!/usr/bin/env node
// Hostile-input run against the live hub (PLAN 7.2, SECURITY.md). Every case
// is a real call to the deployed realm, made through gnomcp with one of its
// agent keys in simulate mode: the chain runs the realm's code on live state
// but nothing is broadcast and no gas is spent. Each case states the exact
// outcome it must produce; the run fails if any differs.
//
// Usage: node scripts/hostile.mjs [profile]   (default: testnet)
// Hub: NOREN_HUB, default gno.land/r/nym-noren001/hub/v6 (the admin, site and
// card cases are v4's; earlier hubs are covered by this script's history).
// Keys: gnomcp's "default" (owns Noren's page, hub admin), "fan", "fan2" (an
// unlisted page with no goal) and "fan3" (no page).
// State it needs on that hub: Fan Test's page with an open goal and a paid
// link (any id and price).

import { refusal, startGnomcp } from "./lib/gnomcp.mjs";

const profile = process.argv[2] ?? "testnet";
const HUB = process.env.NOREN_HUB ?? "gno.land/r/nym-noren001/hub/v6";
const FAN_TEST = "g15xvy5ahp06k54q3acne7z4vlsee9h6ec2yf8ey"; // a page with an open goal and a paid link
const NOREN = "g176nfw8ucuyrv7kpdzjqugx4zvuj8g2f8dwud5d"; // Noren's page, owned by the default key
const NO_PAGE = "g1fkehhutgkcl8mk3lzzjqmjp245jx6nnd23gjm3"; // fan3: a wallet with no page

const { tool, close } = await startGnomcp({ profile, client: "noren-hostile" });

// The paid link's live hash, so the price case is judged on price alone.
const linkView = await tool("gno_eval", { path: HUB, expr: `GetPage("${FAN_TEST}")` });
const hash = /"?([0-9a-f]{64})"?/.exec(linkView.text)?.[1] ?? "";
const linkId = /\(struct\{\("([a-z0-9-]+)" string\),\("[^"]*" string\),\(\d+ int64\),\("[0-9a-f]{64}" string\)/.exec(linkView.text)?.[1] ?? "";
// The link's price and the open goal's number, read live, so each case tests what it says.
const price = Number(new RegExp(`\\("${linkId}" string\\),\\("[^"]*" string\\),\\((\\d+) int64\\)`).exec(linkView.text)?.[1] ?? NaN);
// GoalView: ID, Title, Target, Raised, Refunded, Backers, Largest, Deadline, Status.
const goalId = Number(/\(struct\{\((\d+) int\),\("[^"]*" string\),\(\d+ int64\),\(\d+ int64\),\(\d+ int64\),\(\d+ int\),\(\d+ int64\),\(\d+ int64\),\("open" string\)/.exec(linkView.text)?.[1] ?? NaN);
const gnot = (u) => (u / 1e6).toString();
if (!hash || !linkId || !Number.isFinite(price) || !Number.isFinite(goalId)) {
  console.error(`Fan Test's page on ${HUB} needs a paid link and an open goal; set them up first (see the header).`);
  close();
  process.exit(2);
}
const wrongHash = "0".repeat(64);

const C = (key, func, args, send, expect, why) => ({ key, func, args, send, expect, why });
const cases = [
  // Money in: amounts, units, origin.
  C("fan", "Tip", [FAN_TEST, ""], "", /attach ugnot, and only ugnot/, "a tip with no coins"),
  C("fan", "Tip", [FAN_TEST, ""], "9999ugnot", /at least 0\.01 GNOT/, "a tip under the minimum"),
  C("default", "Tip", [NOREN, ""], "1000000ugnot", /you cannot pay your own page/, "an owner tipping their own page"),
  C("fan", "Tip", [NO_PAGE, ""], "1000000ugnot", /there is no Noren page for/, "a tip to a wallet with no page"),
  C("fan", "Tip", ["not-an-address", ""], "1000000ugnot", /invalid address|bech32|address/i, "a tip to garbage"),
  C("fan", "Tip", [FAN_TEST, "hi\n# fake heading"], "1000000ugnot", /line breaks or control characters/, "a message that breaks the markdown"),
  C("fan", "Tip", [FAN_TEST, "x".repeat(200)], "1000000ugnot", /too long/, "an overlong message"),
  // Goals.
  C("fan", "Pledge", [NO_PAGE, "1", ""], "1000000ugnot", /there is no Noren page for/, "a pledge to a wallet that has no page"),
  C("fan", "Refund", [FAN_TEST, String(goalId)], "", /refunds open only when a goal is missed, cancelled or never withdrawn/, "a refund from a goal still running"),
  C("fan", "Refund", [FAN_TEST, "99"], "", /no such goal/, "a refund from a goal that never existed"),
  C("fan", "Withdraw", [], "", /there is no Noren page for/, "a withdraw by a wallet with no page"),
  C("fan2", "SetGoal", ["Too short", "1000000", "5"], "", /between 100 and 3,600,000 blocks/, "a goal that ends almost at once"),
  C("default", "SetGoal", ["Pay me", "1000000", "1000"], "5ugnot", /takes no coins/, "coins attached to setting a goal"),
  // Paid links.
  C("fan", "Unlock", [FAN_TEST, linkId, wrongHash], `${price}ugnot`, /changed since you opened it/, "an unlock pinned to a hash the owner never set"),
  C("fan", "Unlock", [FAN_TEST, linkId, hash], `${price - 10_000}ugnot`, /attach exactly the link's price/, `an unlock that underpays (${gnot(price - 10_000)} of ${gnot(price)} GNOT)`),
  C("fan", "Unlock", [FAN_TEST, linkId, hash], `${price + 10_000}ugnot`, /attach exactly the link's price/, `an unlock that overpays (${gnot(price + 10_000)} of ${gnot(price)} GNOT)`),
  C("fan", "Unlock", [FAN_TEST, "no-such-link", hash], `${price}ugnot`, /no such paid link/, "an unlock of a link that does not exist"),
  C("default", "SetPaidLink", ["BAD ID", "Label", "500000", wrongHash], "", /a-z, 0-9 and -/, "a paid link id with spaces and capitals"),
  C("default", "SetPaidLink", ["ok-id", "Label", "500000", "xyz"], "", /64 lowercase hex/, "a paid link with a malformed hash"),
  // Community.
  C("fan", "React", [FAN_TEST, "poop"], "", /unknown reaction/, "an unknown reaction"),
  C("fan", "React", [FAN_TEST, "sakura"], "5ugnot", /takes no coins/, "coins attached to a reaction"),
  C("fan", "HangEma", [FAN_TEST, "x".repeat(121)], "", /too long/, "an overlong wish"),
  C("fan", "PinEma", ["1"], "", /there is no Noren page for/, "pinning by a wallet with no page"),
  C("default", "PinEma", ["999999"], "", /no such wish|left the wall/, "pinning a wish that does not exist"),
  C("default", "SetWishes", ["garbage"], "", /each wish is: name, icon, cost/, "a malformed wishlist"),
  C("default", "OpenPage", ["caviar", "1000000", "", "true"], "", /unknown tip unit/, "an unknown tip unit"),
  // The wall's switch (hub v3).
  C("fan3", "SetEmaWall", ["true"], "", /there is no Noren page for/, "closing a wall by a wallet with no page"),
  C("default", "SetEmaWall", ["true"], "5ugnot", /takes no coins/, "coins attached to the wall switch"),
  // Admin.
  C("fan", "SetFrozen", ["true"], "", /only the hub admin can do this/, "a non-admin freezing the hub"),
  C("fan", "ProposeAdmin", [NO_PAGE], "", /only the hub admin can do this/, "a non-admin offering the hub to someone"),
  C("fan", "AcceptAdmin", [], "", /the admin role was not offered to you/, "taking the admin role without an offer"),
  C("fan", "ProposeSite", ["https://evil.example"], "", /only the hub admin can do this/, "a non-admin pointing paid links at another site"),
  C("fan", "ClearSite", [], "", /only the hub admin can do this/, "a non-admin clearing the site"),
  C("fan", "ApplySite", [], "", /no site address is waiting/, "applying a site change nobody proposed"),
  C("default", "ProposeSite", ["http://noren.example"], "", /https:\/\/ address without a trailing slash/, "a site that is not https"),
  C("default", "ProposeSite", ["https://noren.example/x\"onclick"], "", /site: |https:\/\/ address/, "a site that would break out of the button"),
  C("default", "ProposeSite", ["https://noren.example"], "5ugnot", /takes no coins/, "coins attached to a site proposal"),
  // The card (hub v4).
  C("fan3", "SetCard", ["Eve", "", "", "sakura", ""], "", /there is no Noren page for/, "a card for a wallet with no page"),
  C("default", "SetCard", ["Noren", "", "", "sakura", "github\thttps://evil.example"], "", /social: /, "a GitHub logo that leads elsewhere"),
  C("default", "SetCard", ["", "", "", "sakura", ""], "", /name: /, "a card with no name"),
  C("default", "SetCard", ["Noren", "", "https://evil.example/a.png", "sakura", ""], "", /avatar: /, "a photo from a host gnoweb will not load"),
  C("default", "SetCard", ["Noren", "", "", "sakura", ""], "5ugnot", /takes no coins/, "coins attached to a card"),
];

let failed = 0;
for (const c of cases) {
  const r = await tool("gno_call", { realm: HUB, func: c.func, args: c.args, key: c.key, simulate: true, ...(c.send ? { send: c.send } : {}) });
  const pass = !r.ok && c.expect.test(r.text);
  if (!pass) failed++;
  console.log(`${pass ? "PASS" : "FAIL"}  ${c.why}\n      ${c.key} ${c.func}${c.send ? ` + ${c.send}` : ""} -> ${r.ok ? "ACCEPTED" : refusal(r.text).slice(0, 140)}`);
}
console.log(`\n${cases.length - failed} of ${cases.length} hostile inputs refused as expected`);
close();
process.exit(failed ? 1 : 0);
