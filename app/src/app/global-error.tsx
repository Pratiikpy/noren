"use client";

/** The last resort when the root layout itself fails: no app styles are loaded here. */
export default function GlobalError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="en">
      <body style={{ margin: 0, fontFamily: "system-ui, sans-serif", background: "#fbf7f0", color: "#2a2440", display: "grid", placeItems: "center", minHeight: "100vh" }}>
        <main style={{ textAlign: "center", padding: 24, maxWidth: 420 }}>
          <h1 style={{ fontSize: 22 }}>Noren couldn&apos;t load</h1>
          <p>gno.land or this site didn&apos;t answer. Your page is safe on chain; try again in a moment.</p>
          <button type="button" onClick={reset} style={{ padding: "10px 18px", borderRadius: 999, border: "2px solid #2a2440", background: "#df4a3d", color: "#fff", fontWeight: 700, cursor: "pointer" }}>
            Try again
          </button>
        </main>
      </body>
    </html>
  );
}
