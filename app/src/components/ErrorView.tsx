"use client";

import Link from "next/link";
import { config } from "@/lib/config";

import { Koban } from "./Koban";

/**
 * What a route shows when a chain read fails while it renders: the page is
 * safe on gno.land, this site just could not read it, and Try again reads it again.
 */
export function ErrorView({ reset, what = "this page", gnowebPath = "" }: { reset: () => void; what?: string; gnowebPath?: string }) {
  return (
    <main className="view on" id="main" tabIndex={-1}>
      <section className="stage public">
        <div className="empty" role="alert">
          <Koban face="worried" style={{ width: 110, margin: "0 auto 8px" }} />
          <h1>gno.land isn&apos;t answering right now</h1>
          <span>
            Noren couldn&apos;t read {what} from the chain. Nothing is lost: everything lives on gno.land. The testnet is sometimes slow; try again in a moment.
          </span>
          <div style={{ marginTop: 14, display: "flex", gap: 10, justifyContent: "center", flexWrap: "wrap" }}>
            <button type="button" className="btn b-shu sm" onClick={reset}>Try again</button>
            {gnowebPath ? (
              <a className="btn sm" href={`${config.gnowebUrl}${gnowebPath}`} target="_blank" rel="noopener noreferrer">
                Open it on gno.land <span aria-hidden="true">↗</span>
                <span className="vh"> (opens in a new tab)</span>
              </a>
            ) : (
              <Link className="btn sm" href="/">Home</Link>
            )}
          </div>
        </div>
      </section>
    </main>
  );
}
