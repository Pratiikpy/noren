export default function Loading() {
  return (
    <main className="view on" id="main" tabIndex={-1}>
      <section className="stage">
        <div className="in" style={{ textAlign: "center", padding: "60px 16px" }}>
          <p className="P" role="status">Opening the page on gno.land…</p>
        </div>
      </section>
    </main>
  );
}
