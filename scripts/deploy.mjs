#!/usr/bin/env node
// Deploys Noren packages to a chain through gnomcp, the official gno MCP
// server, so the files are sent byte for byte from disk and gnomcp signs with
// its own agent key (this script never sees a key).
//
// Usage:
//   node scripts/deploy.mjs <profile> <package dir> [<package dir> ...]
//   node scripts/deploy.mjs testnet gno/p/noren/v2 gno/r/hub/v6
//
// Test files are not deployed. GNOMCP_BIN overrides the gnomcp binary.

import { spawn } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";

const [profile, ...dirs] = process.argv.slice(2);
if (!profile || dirs.length === 0) {
  console.error("usage: node scripts/deploy.mjs <profile> <package dir>...");
  process.exit(2);
}

const bin = process.env.GNOMCP_BIN ?? "gnomcp";
const child = spawn(bin, [], { stdio: ["pipe", "pipe", "inherit"] });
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

function packageFiles(dir) {
  return readdirSync(dir)
    .filter((f) => (f.endsWith(".gno") && !f.endsWith("_test.gno") && !f.endsWith("_filetest.gno")) || f === "gnomod.toml")
    .sort()
    .map((name) => ({ name, body: readFileSync(join(dir, name), "utf8").replace(/\r\n/g, "\n") }));
}

function modulePath(dir) {
  const m = /^module\s*=\s*"([^"]+)"/m.exec(readFileSync(join(dir, "gnomod.toml"), "utf8"));
  if (!m) throw new Error(`no module path in ${dir}/gnomod.toml`);
  return m[1];
}

const init = await request("initialize", {
  protocolVersion: "2025-06-18",
  capabilities: {},
  clientInfo: { name: "noren-deploy", version: "1" },
});
if (init.error) throw new Error(JSON.stringify(init.error));
child.stdin.write(JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" }) + "\n");

let failed = false;
for (const d of dirs) {
  const dir = resolve(d);
  const path = modulePath(dir);
  const files = packageFiles(dir);
  console.log(`deploying ${path} (${files.map((f) => f.name).join(", ")}) to ${profile}`);
  const res = await request("tools/call", { name: "gno_addpkg", arguments: { profile, deploy_path: path, files } });
  const text = res.result?.content?.map((c) => c.text).join("\n") ?? JSON.stringify(res.error ?? res);
  console.log(text);
  if (res.error || res.result?.isError) {
    failed = true;
    break;
  }
}
child.stdin.end();
child.kill();
process.exit(failed ? 1 : 0);
