#!/usr/bin/env node
// Hostile-input run against the live hub (PLAN 7.2, SECURITY.md). Every case
// is a real call to the deployed realm, made through gnomcp with one of its
// agent keys in simulate mode: the chain runs the realm's code on live state
// but nothing is broadcast and no gas is spent. Each case states the exact
// outcome it must produce; the run fails if any differs.
//
// Usage: node scripts/hostile.mjs [profile]   (default: testnet)
// Keys: gnomcp's "default" (owns Noren's page, hub admin), "fan", "fan3".

import { spawn } from "node:child_process";

const profile = process.argv[2] ?? "testnet";
const HUB = "gno.land/r/nym-noren001/hub/v2";
const FAN_TEST = "g15xvy5ahp06k54q3acne7z4vlsee9h6ec2yf8ey"; // a page with an open goal and a paid link
const NOREN = "g176nfw8ucuyrv7kpdzjqugx4zvuj8g2f8dwud5d"; // Noren's page, owned by the default key
const NO_PAGE = "g1fkehhutgkcl8mk3lzzjqmjp245jx6nnd23gjm3"; // fan3: a wallet with no page

const child = spawn(process.env.GNOMCP_BIN ?? "gnomcp", [], { stdio: ["pipe", "pipe", "inherit"] });
let buffer = "";
const pending = new Map();
let nextId = 1;
child.stdout.setEncoding("utf8");
child.stdout.on("data", (chunk) => {
  buffer += chunk;
  let i;
  while ((i = buffer.indexOf("\n")) >= 0) {
    const line = buffer.slice(0, i).trim();
    buffer = buffer.slice(i + 1);
    if (!line) continue;
    const msg = JSON.parse(line);
    if (msg.id && pending.has(msg.id)) {
      pending.get(msg.id)(msg);
      pending.delete(msg.id);
    }
  }
});
function request(method, params) {
  const id = nextId++;
  child.stdin.write(JSON.stringify({ jsonrpc: "2.0", id, method, params }) + "\n");
  return new Promise((res) => pending.set(id, res));
}
async function tool(name, args) {
  const res = await request("tools/call", { name, arguments: { profile, ...args } });
  const text = res.result?.content?.map((c) => c.text).join("\n") ?? JSON.stringify(res.error ?? res);
  return { ok: !res.error && !res.result?.isError, text };
}

const init = await request("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "noren-hostile", version: "1" } });
if (init.error) throw new Error(JSON.stringify(init.error));
child.stdin.write(JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" }) + "\n");

// The paid link's live hash, so the price case is judged on price alone.
const linkView = await tool("gno_eval", { path: HUB, expr: `GetPage("${FAN_TEST}")` });
const hash = /"?([0-9a-f]{64})"?/.exec(linkView.text)?.[1] ?? "";
const linkId = /brush-pack[a-z0-9-]*/.exec(linkView.text)?.[0] ?? "brush-pack-v2-2em0";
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
  C("fan", "Pledge", [NOREN, ""], "1000000ugnot", /no open goal/, "a pledge to a page without a goal"),
  C("fan", "Refund", [FAN_TEST, "1"], "", /refunds open only when a goal is missed or cancelled/, "a refund from a goal still running"),
  C("fan", "Refund", [FAN_TEST, "99"], "", /no such goal/, "a refund from a goal that never existed"),
  C("fan", "Withdraw", [], "", /there is no Noren page for/, "a withdraw by a wallet with no page"),
  C("default", "SetGoal", ["Too short", "1000000", "5"], "", /between 100 and 3,600,000 blocks/, "a goal that ends almost at once"),
  C("default", "SetGoal", ["Pay me", "1000000", "1000"], "5ugnot", /takes no coins/, "coins attached to setting a goal"),
  // Paid links.
  C("fan", "Unlock", [FAN_TEST, linkId, wrongHash], "500000ugnot", /changed since you opened it/, "an unlock pinned to a hash the owner never set"),
  C("fan", "Unlock", [FAN_TEST, linkId, hash], "400000ugnot", /attach exactly the link's price/, "an unlock that underpays (0.4 of 0.5 GNOT)"),
  C("fan", "Unlock", [FAN_TEST, linkId, hash], "600000ugnot", /attach exactly the link's price/, "an unlock that overpays (0.6 of 0.5 GNOT)"),
  C("fan", "Unlock", [FAN_TEST, "no-such-link", hash], "500000ugnot", /no such paid link/, "an unlock of a link that does not exist"),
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
  // Admin.
  C("fan", "SetFrozen", ["true"], "", /only the hub admin can do this/, "a non-admin freezing the hub"),
  C("fan", "TransferAdmin", [NO_PAGE], "", /only the hub admin can do this/, "a non-admin taking the hub"),
];

let failed = 0;
for (const c of cases) {
  const r = await tool("gno_call", { realm: HUB, func: c.func, args: c.args, key: c.key, simulate: true, ...(c.send ? { send: c.send } : {}) });
  const pass = !r.ok && c.expect.test(r.text);
  if (!pass) failed++;
  const said = /simulate: ([^\n]*)/.exec(r.text)?.[1] ?? r.text.split("\n")[0];
  console.log(`${pass ? "PASS" : "FAIL"}  ${c.why}\n      ${c.key} ${c.func}${c.send ? ` + ${c.send}` : ""} -> ${r.ok ? "ACCEPTED" : said.slice(0, 140)}`);
}
console.log(`\n${cases.length - failed} of ${cases.length} hostile inputs refused as expected`);
child.stdin.end();
child.kill();
process.exit(failed ? 1 : 0);
