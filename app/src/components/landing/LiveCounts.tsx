// The landing's live numbers (F23): read from the Noren hub on chain, summed
// by the hub's own state (getHubTotals), refreshed every few minutes. A failed
// read is not cached and the band says so, rather than showing made-up
// numbers or vanishing without a trace. The figures are read per visit, never
// while building, so a slow chain cannot fail a build.

import { cacheLife } from "next/cache";
import { connection } from "next/server";

import { getHubTotals } from "@/lib/chain";
import { config, webPath } from "@/lib/config";
import { gnot } from "@/lib/gno";

async function totals() {
  "use cache";
  cacheLife({ stale: 60, revalidate: 300, expire: 3600 });
  return getHubTotals();
}

function Band({ children }: { children: React.ReactNode }) {
  const network = config.chainId === "gnoland-1" ? "gno.land" : "the gno.land testnet";
  return (
    <section className="sec" aria-labelledby="live-h" style={{ paddingBottom: 0 }}>
      <div className="in">
        <div className="head">
          <span className="k"><b lang="ja" aria-hidden="true">今</b> right now</span>
          <h2 className="H2" id="live-h">Live on {network}</h2>
          <p className="P">
            Read from the Noren hub itself, <a href={`${config.gnowebUrl}${webPath(config.hubPath)}`} target="_blank" rel="noopener noreferrer">{webPath(config.hubPath).slice(1)}</a>, a few minutes ago. Nothing here comes from a Noren database.
          </p>
        </div>
        {children}
      </div>
    </section>
  );
}

const CARDS = [
  { label: "Pages open", note: "each in its owner's own realm" },
  { label: "Sent to creators", note: "tips and paid links, 0% taken", acc: "#4a6fa8" },
  { label: "Pledged to goals", note: "held for goals, after refunds", acc: "#5f8a4a" },
  { label: "Wishes hung", note: "on ema walls", acc: "var(--kin)" },
];

/** The band's shape while the numbers load, so nothing jumps when they arrive. */
export function LiveCountsPlaceholder() {
  return (
    <Band>
      <div className="stats" aria-busy="true">
        {CARDS.map((c) => (
          <div key={c.label} className="stat" style={c.acc ? { ["--acc" as string]: c.acc } : undefined}>
            <small>{c.label}</small><b>—</b><em>reading gno.land…</em>
          </div>
        ))}
      </div>
    </Band>
  );
}

export async function LiveCounts() {
  await connection();
  const t = await totals().catch(() => null);
  if (!t) {
    return (
      <Band>
        <p className="hint" role="status" style={{ textAlign: "center" }}>gno.land didn&apos;t answer just now, so the live numbers aren&apos;t shown. They&apos;re back on the next visit.</p>
      </Band>
    );
  }
  if (t.pages === 0) return null;
  return (
    <Band>
      <div className="stats">
        <div className="stat"><small>Pages open</small><b>{t.pages}</b><em>each in its owner&apos;s own realm</em></div>
        <div className="stat" style={{ ["--acc" as string]: "#4a6fa8" }}><small>Sent to creators</small><b>{gnot(t.tippedUgnot)} <span className="u">GNOT</span></b><em>tips and paid links, 0% taken</em></div>
        <div className="stat" style={{ ["--acc" as string]: "#5f8a4a" }}><small>Pledged to goals</small><b>{gnot(t.pledgedUgnot)} <span className="u">GNOT</span></b><em>held for goals, after refunds</em></div>
        <div className="stat" style={{ ["--acc" as string]: "var(--kin)" }}><small>Wishes hung</small><b>{t.wishes}</b><em>{t.supports} supporter seal{t.supports === 1 ? "" : "s"} given</em></div>
      </div>
    </Band>
  );
}
