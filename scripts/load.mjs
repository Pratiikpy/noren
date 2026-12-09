#!/usr/bin/env node
// Load run against the live hub (PLAN 7.2): many real tips to one page from
// several wallets, broadcast through gnomcp's agent keys. It checks that cost
// does not grow with a page's history: gas per tip and storage per repeat tip
// stay flat, and the page's render stays bounded (recent supporters capped).
//
// Usage: node scripts/load.mjs <page> <tips per key> <key> [<key> ...]
//   node scripts/load.mjs g176nfw8ucuyrv7kpdzjqugx4zvuj8g2f8dwud5d 20 fan2 fan3

import { spawn } from "node:child_process";

const [page, perKeyRaw, ...keys] = process.argv.slice(2);
const perKey = Number(perKeyRaw);
if (!page || !perKey || keys.length === 0) {
  console.error("usage: node scripts/load.mjs <page> <tips per key> <key>...");
  process.exit(2);
}
const HUB = "gno.land/r/nym-noren001/hub/v2";
const INDEXER = "https://indexer.onyx.testnets.gno.land/graphql/query";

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
  const res = await request("tools/call", { name, arguments: { profile: "testnet", ...args } });
  const text = res.result?.content?.map((c) => c.text).join("\n") ?? JSON.stringify(res.error ?? res);
  return { ok: !res.error && !res.result?.isError, text };
}
const init = await request("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "noren-load", version: "1" } });
if (init.error) throw new Error(JSON.stringify(init.error));
child.stdin.write(JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" }) + "\n");

async function storageOf(hashHex) {
  const b64 = Buffer.from(hashHex, "hex").toString("base64");
  const q = `{ getTransactions(where: { hash: { eq: "${b64}" } }, limit: 1) { response { events { ... on StorageDepositEvent { bytes_delta } } } } }`;
  for (let tries = 0; tries < 10; tries++) {
    const r = await fetch(INDEXER, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ query: q }) }).then((x) => x.json());
    const tx = r.data?.getTransactions?.[0];
    if (tx) return tx.response.events.filter((e) => e && "bytes_delta" in e).reduce((s, e) => s + e.bytes_delta, 0);
    await new Promise((res) => setTimeout(res, 3000));
  }
  return null;
}

const rows = [];
for (let n = 0; n < perKey; n++) {
  for (const key of keys) {
    const r = await tool("gno_call", { realm: HUB, func: "Tip", args: [page, `load run ${n + 1}`], key, send: "10000ugnot" });
    const gas = Number(/GasUsed:\s*(\d+)/.exec(r.text)?.[1] ?? NaN);
    const hash = /TxHash:\s*([0-9a-f]{64})/.exec(r.text)?.[1] ?? "";
    rows.push({ key, n: n + 1, ok: r.ok, gas, hash });
    process.stdout.write(`${r.ok ? "." : "x"}`);
    if (!r.ok) console.log(`\n${key} tip ${n + 1} failed: ${r.text.split("\n")[0]}`);
  }
}
console.log();

const ok = rows.filter((r) => r.ok);
const first = ok.filter((r) => r.n === 1);
const repeat = ok.filter((r) => r.n > 1);
const firstGas = first.map((r) => r.gas);
const repeatGas = repeat.map((r) => r.gas);
const early = repeat.filter((r) => r.n <= 3).map((r) => r.gas);
const late = repeat.filter((r) => r.n > perKey - 3).map((r) => r.gas);
const avg = (xs) => Math.round(xs.reduce((s, x) => s + x, 0) / Math.max(1, xs.length));
console.log(`${ok.length} of ${rows.length} tips went through`);
console.log(`gas, first tip per wallet: ${firstGas.join(", ")}`);
console.log(`gas, repeat tips: min ${Math.min(...repeatGas)}, max ${Math.max(...repeatGas)}, early avg ${avg(early)}, late avg ${avg(late)}`);
const sample = [...first.slice(0, 1), ...repeat.slice(0, 2), ...repeat.slice(-2)];
for (const r of sample) console.log(`storage ${r.key} tip ${r.n}: ${await storageOf(r.hash)} bytes  (tx ${r.hash.slice(0, 16)}…)`);
const view = await tool("gno_eval", { path: HUB, expr: `GetPage("${page}")` });
const render = await tool("gno_render", { path: HUB, render_path: `page/${page}` });
console.log(`page render after the run: ${render.text.length} characters; recent supporters shown: ${(render.text.match(/load run/g) ?? []).length}`);
console.log(view.text.split("\n").slice(0, 3).join(" ").slice(0, 300));
child.stdin.end();
child.kill();
process.exit(ok.length === rows.length ? 0 : 1);
