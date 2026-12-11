import type { Metadata } from "next";
import Link from "next/link";

import { Koban } from "@/components/Koban";

export const metadata: Metadata = { title: "Page not found", robots: { index: false } };

/** Any address on the site that leads nowhere. */
export default function NotFound() {
  return (
    <main className="view on" id="main" tabIndex={-1}>
      <section className="stage public">
        <div className="empty">
          <Koban face="worried" style={{ width: 110, margin: "0 auto 8px" }} />
          <h1>Nothing hangs here</h1>
          <span>This address isn&apos;t a page. Pages live at names like /nym-hanamori001.</span>
          <div style={{ marginTop: 14, display: "flex", gap: 10, justifyContent: "center" }}>
            <Link className="btn sm" href="/">Home</Link>
            <Link className="btn b-shu sm" href="/make">Open my page</Link>
          </div>
        </div>
      </section>
    </main>
  );
}
