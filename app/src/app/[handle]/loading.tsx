import { Koban } from "@/components/Koban";

export default function Loading() {
  return (
    <main className="view on" id="main" tabIndex={-1}>
      <section className="stage public">
        <div className="empty" role="status">
          <Koban style={{ width: 110, margin: "0 auto 8px" }} />
          <b>Opening the curtain…</b>
          <span>Reading this page from gno.land.</span>
        </div>
      </section>
    </main>
  );
}
