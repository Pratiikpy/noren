import type { Metadata } from "next";
import { Suspense } from "react";

import { Koban } from "@/components/Koban";
import { Street } from "@/components/Street";
import { getStreetCards } from "@/lib/street-server";

export const metadata: Metadata = {
  title: "The street",
  description: "Noren pages that chose to be found: creators on gno.land with tips, goals and a wall of wishes.",
};

async function StreetFromChain() {
  return <Street cards={await getStreetCards()} />;
}

export default function DiscoverPage() {
  return (
    <main className="view on">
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
