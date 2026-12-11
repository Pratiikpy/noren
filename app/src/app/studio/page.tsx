import type { Metadata } from "next";

import { Studio } from "@/components/studio/Studio";

export const metadata: Metadata = {
  title: "Studio",
  description: "Your Noren page at a glance: supporters, where the money came from, recent activity and your share kit, read from gno.land.",
  robots: { index: false },
};

export default function StudioPage() {
  return (
    <main className="view on" id="main" tabIndex={-1}>
      <section className="stage">
        <div className="in">
          <Studio />
        </div>
      </section>
    </main>
  );
}
