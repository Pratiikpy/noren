#!/usr/bin/env node
// Proves hub v3's wish-wall defences on the live chain (ADR-27), with real
// transactions from throwaway wallets:
//   1. ten wallets that do not support a page fill its shared budget, and an
//      eleventh is refused;
//   2. a supporter still hangs a wish while the budget is spent;
//   3. the owner closes the wall to non-supporters, a non-supporter is
//      refused, the owner still writes, and the owner opens it again.
//
// Usage: node scripts/wall.mjs <page owner key> <supporter key> <outsider key>
//   node scripts/wall.mjs default fan2 fan3
// The page must be open on hub v3 and owned by the first key. Throwaway keys
// are made for the run (gnomcp's key cap is raised for this process only),
// funded from the supporter key, and deleted afterwards with what they hold
// sent back.

import { refusal, startGnomcp, txHash } from "./lib/gnomcp.mjs";

const [ownerKey, supporterKey, outsiderKey] = process.argv.slice(2);
if (!ownerKey || !supporterKey || !outsiderKey) {
  console.error("usage: node scripts/wall.mjs <owner key> <supporter key> <outsider key>");
  process.exit(2);
}
const HUB = process.env.NOREN_HUB ?? "gno.land/r/nym-noren001/hub/v4";
const BUDGET = 10; // hub v3 EmaOpenPerWindow
const FLOOD = Array.from({ length: BUDGET + 1 }, (_, i) => `wall${i + 1}`);
const GAS_MONEY = 1_000_000; // ugnot per throwaway wallet: one wish's fee and storage, swept back after

const { tool, close } = await startGnomcp({ env: { GNOMCP_AGENT_MAX_KEYS: "32" }, client: "noren-wall" });
let failed = 0;
const check = (pass, what, detail) => {
  if (!pass) failed++;
  console.log(`${pass ? "PASS" : "FAIL"}  ${what}${detail ? `\n      ${detail}` : ""}`);
};

// gno_key_list answers one "<name>\t<address>" line per key.
const keyLines = (await tool("gno_key_list", {})).text.split("\n");
const keys = new Map(keyLines.map((l) => l.trim().split("\t")).filter((p) => p.length === 2));
const addressOf = (name) => keys.get(name);
const page = addressOf(ownerKey);
if (!page) throw new Error(`no key named ${ownerKey}`);

// Start from a fresh budget window.
const view = await tool("gno_eval", { path: HUB, expr: `GetPage("${page}")` });
if (!view.ok || /false\)\s*$/.test(view.text.trim())) throw new Error(`there is no page for ${page} on ${HUB}`);

// On Windows gnomcp writes the key file and then fails to fsync its folder
// ("sync dir ... Access is denied"); the key is complete, so a key that
// gno_key_list now shows is taken as made.
const listed = async (name) => (await tool("gno_key_list", {})).text.split("\n").some((l) => l.startsWith(`${name}\t`));
for (const k of FLOOD) {
  const made = await tool("gno_key_generate", { key: k });
  const usable = made.ok || /already/.test(made.text) || (/sync dir/.test(made.text) && (await listed(k)));
  if (!usable) throw new Error(made.text);
  const sent = await tool("gno_key_send", { from: supporterKey, to: k, amount: GAS_MONEY });
  if (!sent.ok) throw new Error(sent.text);
}

try {
  // 1. The shared budget for wallets that do not support the page.
  let landed = 0;
  for (const k of FLOOD.slice(0, BUDGET)) {
    const r = await tool("gno_call", { realm: HUB, func: "HangEma", args: [page, `hello from ${k}`], key: k });
    if (r.ok) landed++;
    else console.log(`      ${k}: ${refusal(r.text)}`);
  }
  check(landed === BUDGET, `${BUDGET} wishes from ${BUDGET} new wallets landed`, `${landed} of ${BUDGET}`);
  const extra = await tool("gno_call", { realm: HUB, func: "HangEma", args: [page, "one more"], key: FLOOD[BUDGET], simulate: true });
  check(!extra.ok && /many new visitors/.test(extra.text), "the eleventh new wallet is refused", refusal(extra.text));

  // 2. A supporter is not held up.
  const tip = await tool("gno_call", { realm: HUB, func: "Tip", args: [page, "for the wall test"], key: supporterKey, send: "10000ugnot" });
  check(tip.ok, "the supporter tips the page", `tx ${txHash(tip.text)}`);
  const sup = await tool("gno_call", { realm: HUB, func: "HangEma", args: [page, "a supporter's wish"], key: supporterKey });
  check(sup.ok, "the supporter hangs a wish while the budget is spent", sup.ok ? `tx ${txHash(sup.text)}` : refusal(sup.text));

  // 3. The owner's switch.
  const closeWall = await tool("gno_call", { realm: HUB, func: "SetEmaWall", args: ["true"], key: ownerKey });
  check(closeWall.ok, "the owner closes the wall to non-supporters", `tx ${txHash(closeWall.text)}`);
  const shut = await tool("gno_call", { realm: HUB, func: "HangEma", args: [page, "let me in"], key: outsiderKey, simulate: true });
  check(!shut.ok && /only this page's supporters can hang wishes here/.test(shut.text), "a non-supporter is refused", refusal(shut.text));
  const own = await tool("gno_call", { realm: HUB, func: "HangEma", args: [page, "Thank you for every wish"], key: ownerKey });
  check(own.ok, "the owner still writes on their own wall", own.ok ? `tx ${txHash(own.text)}` : refusal(own.text));
  const render = await tool("gno_render", { realm: HUB, path: `page/${page}` });
  check(/Only this page's supporters can hang wishes here\./.test(render.text), "gnoweb shows the wall is for supporters");
  const openWall = await tool("gno_call", { realm: HUB, func: "SetEmaWall", args: ["false"], key: ownerKey });
  check(openWall.ok, "the owner opens the wall again", `tx ${txHash(openWall.text)}`);
  const reopened = await tool("gno_render", { realm: HUB, path: `page/${page}` });
  check(!/Only this page's supporters can hang wishes here\./.test(reopened.text), "gnoweb shows the wall open again");
} finally {
  // Sweep what each throwaway wallet holds back to the supporter key, then delete it.
  for (const k of FLOOD) {
    const swept = await tool("gno_key_delete", { key: k, sweep_to: supporterKey });
    if (!swept.ok) {
      const dropped = await tool("gno_key_delete", { key: k, force: true });
      const note = dropped.ok ? "" : ` (failed: ${dropped.text.split("\n")[0]})`;
      console.log(`      ${k}: balance at or below one fee, deleted${note}`);
    }
  }
  close();
}
console.log(`\n${failed ? `${failed} check(s) failed` : "every check passed"}`);
process.exit(failed ? 1 : 0);
