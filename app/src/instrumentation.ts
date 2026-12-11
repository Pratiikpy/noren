// Runs once per server process. Everything it does needs Node.js, so it lives
// in instrumentation-node.ts and is loaded only on that runtime.
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { registerNode } = await import("./instrumentation-node");
    await registerNode();
  }
}
