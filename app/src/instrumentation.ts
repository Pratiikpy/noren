// Runs once per server process.
//   - Starts the alert worker (F17). It needs the server's sealing key, so a
//     server without NOREN_UNLOCK_KEY sends no alerts; NOREN_ALERTS=off stops
//     it on a server that should not send them (a second instance, a preview).
//   - Warns when a production server can't tell clients apart: without
//     NOREN_TRUSTED_PROXY_HOPS, rate limits fall back to one shared budget per
//     bucket, which one busy client could use up for everyone.
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  if (process.env.NODE_ENV === "production" && !(Number(process.env.NOREN_TRUSTED_PROXY_HOPS) >= 1)) {
    console.warn(
      "noren: NOREN_TRUSTED_PROXY_HOPS is not set, so rate limits can't tell clients apart. Set it to the number of proxies in front of this server (usually 1).",
    );
  }
  if (process.env.NOREN_ALERTS === "off" || !process.env.NOREN_UNLOCK_KEY) return;
  const { startAlerts } = await import("./server/alerts-worker");
  startAlerts();
}
