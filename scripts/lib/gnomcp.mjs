// A minimal MCP client for gnomcp over stdio, shared by the scripts that
// exercise the live hub (hostile.mjs, load.mjs, wall.mjs). Each call goes to
// the real chain through gnomcp's own tools; keys stay in gnomcp's keystore.

import { spawn } from "node:child_process";

/**
 * Starts gnomcp and returns `tool(name, args)`, which resolves to
 * `{ ok, text }`, plus `close()`. `env` is added to gnomcp's environment
 * (for example a higher GNOMCP_AGENT_MAX_KEYS for one run).
 */
export async function startGnomcp({ profile = "testnet", env = {}, client = "noren-script" } = {}) {
  const child = spawn(process.env.GNOMCP_BIN ?? "gnomcp", [], {
    stdio: ["pipe", "pipe", "inherit"],
    env: { ...process.env, ...env },
  });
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
  const request = (method, params) => {
    const id = nextId++;
    child.stdin.write(JSON.stringify({ jsonrpc: "2.0", id, method, params }) + "\n");
    return new Promise((res) => pending.set(id, res));
  };
  const init = await request("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: client, version: "1" } });
  if (init.error) throw new Error(JSON.stringify(init.error));
  child.stdin.write(JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" }) + "\n");

  async function tool(name, args) {
    const res = await request("tools/call", { name, arguments: { profile, ...args } });
    const text = res.result?.content?.map((c) => c.text).join("\n") ?? JSON.stringify(res.error ?? res);
    return { ok: !res.error && !res.result?.isError, text };
  }
  function close() {
    child.stdin.end();
    child.kill();
  }
  return { tool, close };
}

/** The tx hash in a gnomcp write result, or "". */
export function txHash(text) {
  return /"tx_hash":"([0-9a-f]{64})"/.exec(text)?.[1] ?? /TxHash:\s*([0-9a-f]{64})/.exec(text)?.[1] ?? "";
}

/** The chain's refusal in a failed gnomcp call, without gnomcp's prefixes. */
export function refusal(text) {
  return (/simulate: ([^\n]*)/.exec(text)?.[1] ?? text.split("\n")[0]).replace(/^call: /, "");
}
