import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";

import { Koban } from "@/components/Koban";
import { Street, StreetUnread } from "@/components/Street";
import { getStreetCards } from "@/lib/street-server";

export const metadata: Metadata = {
  title: "The street",
  description: "Noren pages that chose to be found: creators on gno.land with tips, goals and a wall of wishes.",
};

/** Read per visit (from the cached street), never while building: a slow chain must not fail a build. */
async function StreetFromChain() {
  await connection();
  let cards: Awaited<ReturnType<typeof getStreetCards>>;
  try {
    cards = await getStreetCards();
  } catch {
    return <StreetUnread />;
  }
  return <Street cards={cards} />;
}

export default function DiscoverPage() {
  return (
    <main className="view on" id="main" tabIndex={-1}>
      <section className="stage">
        <div className="in">
          <div className="head">
            <span className="k"><b>商店街</b> the street</span>
            <h1 className="H2">Noren hanging on the street tonight</h1>
            <p className="P">Pages that chose to be found. Every one lives in its owner&apos;s own corner of gno.land.</p>
          </div>
          <Suspense
            fallback={
              <div className="empty" role="status">
                <Koban style={{ width: 110, margin: "0 auto 8px" }} />
                <b>Walking down the street…</b>
                <span>Reading the pages from gno.land.</span>
              </div>
            }
          >
            <StreetFromChain />
          </Suspense>
        </div>
      </section>
    </main>
  );
}
