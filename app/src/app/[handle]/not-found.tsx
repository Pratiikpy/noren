import Link from "next/link";

import { Koban } from "@/components/Koban";

export default function NotFound() {
  return (
    <main className="view on" id="main" tabIndex={-1}>
      <section className="stage public">
        <div className="empty">
          <Koban face="worried" style={{ width: 110, margin: "0 auto 8px" }} />
          <h1>No page by that name yet</h1>
          <span>Maybe it&apos;s yours to open?</span>
          <div style={{ marginTop: 14 }}><Link className="btn b-shu sm" href="/make">Open my page</Link></div>
        </div>
      </section>
    </main>
  );
}
