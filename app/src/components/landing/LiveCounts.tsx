// The landing's live numbers (F23): read from the Noren hub on chain, summed
// by the hub's own state (getHubTotals), refreshed every few minutes. If the
// chain can't be read, the band is left out rather than showing made-up
// numbers.

import { cacheLife } from "next/cache";

import { getHubTotals } from "@/lib/chain";
import { config, webPath } from "@/lib/config";
import { gnot } from "@/lib/gno";

async function totals() {
  "use cache";
  cacheLife({ stale: 60, revalidate: 300, expire: 3600 });
  return getHubTotals().catch(() => null);
}

export async function LiveCounts() {
  const t = await totals();
  if (!t || t.pages === 0) return null;
  const network = config.chainId === "gnoland-1" ? "gno.land" : "the gno.land testnet";
  return (
    <section className="sec" aria-labelledby="live-h" style={{ paddingBottom: 0 }}>
      <div className="in">
        <div className="head">
          <span className="k"><b>今</b> right now</span>
          <h2 className="H2" id="live-h">Live on {network}</h2>
          <p className="P">
            Read from the Noren hub itself, <a href={`${config.gnowebUrl}${webPath(config.hubPath)}`} target="_blank" rel="noopener noreferrer">{webPath(config.hubPath).slice(1)}</a>, a few minutes ago. Nothing here comes from a Noren database.
          </p>
        </div>
        <div className="stats">
          <div className="stat"><small>Pages open</small><b>{t.pages}</b><em>each in its owner&apos;s own realm</em></div>
          <div className="stat" style={{ ["--acc" as string]: "#4a6fa8" }}><small>Sent to creators</small><b>{gnot(t.tippedUgnot)} <span className="u">GNOT</span></b><em>tips and paid links, 0% taken</em></div>
          <div className="stat" style={{ ["--acc" as string]: "#5f8a4a" }}><small>Pledged to goals</small><b>{gnot(t.pledgedUgnot)} <span className="u">GNOT</span></b><em>refunded if a goal is missed</em></div>
          <div className="stat" style={{ ["--acc" as string]: "var(--kin)" }}><small>Wishes hung</small><b>{t.wishes}</b><em>{t.supports} supporter seal{t.supports === 1 ? "" : "s"} given</em></div>
        </div>
      </div>
    </section>
  );
}
