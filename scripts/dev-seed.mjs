#!/usr/bin/env node
// Seeds a fresh local chain (scripts/dev-chain.sh) with a demo page: gnodev's
// built-in test1 account opens its tips on the hub, so the app and the chain
// integration tests have a page to read. Signs through gnomcp's "local"
// profile, which uses test1.

import { refusal, startGnomcp, txHash } from "./lib/gnomcp.mjs";

const HUB = process.env.NOREN_HUB ?? "gno.land/r/nym-noren001/hub/v3";
const { tool, close } = await startGnomcp({ profile: "local", client: "noren-dev-seed" });
// gnodev's proxy answers /status before the node serves queries (a 502), so
// keep trying for a while when the failure is the chain not answering yet.
let r;
for (let attempt = 0; attempt < 30; attempt++) {
  r = await tool("gno_call", { realm: HUB, func: "OpenPage", args: ["matcha", "1000000", "Thank you for the matcha!", "true"] });
  // "unknown address": test1 is not in state yet for a moment after start.
  if (r.ok || !/status code received, 50\d|connection refused|EOF|unknown address/.test(r.text)) break;
  await new Promise((res) => setTimeout(res, 2000));
}
close();
if (!r.ok) {
  console.error(`dev seed: OpenPage failed: ${refusal(r.text)}`);
  process.exit(1);
}
console.log(`dev seed: test1 opened its page on ${HUB} (tx ${txHash(r.text) || "local"})`);
