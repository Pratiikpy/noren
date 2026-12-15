// The Node.js half of the startup hook (instrumentation.ts imports it only on
// the Node.js runtime, so nothing here is compiled for the Edge runtime).
//   - Refuses to start a production server whose settings would break
//     signed requests or rate limits (server/env-check.ts), naming each one.
//   - Starts store backups to NOREN_BACKUP_DIR (server/backup.ts).
//   - Starts the alert worker (F17). It needs the server's sealing key, so a
//     server without NOREN_UNLOCK_KEY sends no alerts; NOREN_ALERTS=off stops
//     it on a server that should not send them (a second instance, a preview).
export async function registerNode() {
  if (process.env.NODE_ENV === "production") {
    const { productionProblems } = await import("./server/env-check");
    const problems = productionProblems(process.env);
    if (problems.length) {
      // Next catches an error thrown here and keeps serving with the hook
      // half-run, so a misconfigured server would answer some requests.
      // Exiting is what "refuses to start" means.
      console.error(["Noren cannot start:", ...problems].join("\n  - "));
      process.exit(1);
    }
  }
  // The store holds sealed data only when the server has its key; back it up then (FEAT-3).
  if (process.env.NOREN_UNLOCK_KEY) {
    const { startBackups } = await import("./server/backup");
    startBackups();
  }
  if (process.env.NOREN_ALERTS === "off" || !process.env.NOREN_UNLOCK_KEY) return;
  // A serverless host has no process that lives between requests; there the
  // scheduled route app/api/cron/alerts runs each pass instead.
  if (process.env.VERCEL) return;
  const { startAlerts } = await import("./server/alerts-worker");
  startAlerts();
}
