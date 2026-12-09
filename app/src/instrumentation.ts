// Runs once per server process.
//   - Starts the alert worker (F17). It needs the server's sealing key, so a
//     server without NOREN_UNLOCK_KEY sends no alerts; NOREN_ALERTS=off stops
//     it on a server that should not send them (a second instance, a preview).
//   - Refuses to start a production server whose settings would break
//     signed requests or rate limits (server/env-check.ts), naming each one.
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  if (process.env.NODE_ENV === "production") {
    const { productionProblems } = await import("./server/env-check");
    const problems = productionProblems(process.env);
    if (problems.length) throw new Error(["Noren cannot start:", ...problems].join("\n  - "));
  }
  if (process.env.NOREN_ALERTS === "off" || !process.env.NOREN_UNLOCK_KEY) return;
  const { startAlerts } = await import("./server/alerts-worker");
  startAlerts();
}
