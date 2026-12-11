"use client";

// The Noren street: listed pages as small shop fronts, sorted and searched
// in the browser over what the server read from the chain.

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";

import { avatarSrc, gnot, THEMES } from "@/lib/gno";
import type { StreetCard } from "@/lib/street-server";

import { Koban } from "./Koban";

type Sort = "loved" | "new" | "goal";

const SORTS: { key: Sort; label: string }[] = [
  { key: "loved", label: "Most loved" },
  { key: "new", label: "Newest" },
  { key: "goal", label: "Goals running" },
];

function score(c: StreetCard, by: Sort): number {
  if (by === "new") return c.openedAt;
  if (by === "goal") return c.goalPct ?? -1;
  return c.supporters * 1_000_000 + c.reactions * 1_000 + c.tippedUgnot / 1e9;
}

export function filterStreet(cards: StreetCard[], query: string, by: Sort): StreetCard[] {
  const q = query.trim().toLowerCase();
  return cards
    .filter((c) => !q || `${c.name} ${c.handle} ${c.bio}`.toLowerCase().includes(q))
    .filter((c) => by !== "goal" || c.goalPct !== null)
    .sort((a, b) => score(b, by) - score(a, by));
}

/** Shop fronts drawn at once; more come in steps, so a long street stays quick. */
export const STREET_STEP = 48;

export function Street({ cards }: { cards: StreetCard[] }) {
  const [by, setBy] = useState<Sort>("loved");
  const [query, setQuery] = useState("");
  const [shown, setShown] = useState(STREET_STEP);
  const list = useMemo(() => filterStreet(cards, query, by), [cards, query, by]);

  return (
    <>
      <div className="filters" role="group" aria-label="Sort">
        {SORTS.map((s) => (
          <button key={s.key} type="button" aria-pressed={by === s.key} onClick={() => { setBy(s.key); setShown(STREET_STEP); }}>{s.label}</button>
        ))}
      </div>
      <input className="inp search" value={query} onChange={(e) => { setQuery(e.target.value); setShown(STREET_STEP); }} placeholder="Search pages…" aria-label="Search pages" />
      <p className="hint" style={{ textAlign: "center", marginBottom: 18 }} role="status">
        {cards.length === 0 ? "" : `${list.length} of ${cards.length} page${cards.length === 1 ? "" : "s"} on the street`}
      </p>
      <div className="grid">
        {list.length === 0 && (
          <div className="empty" style={{ gridColumn: "1/-1" }}>
            <Koban face="worried" style={{ width: 110, margin: "0 auto 8px" }} />
            {cards.length === 0 ? (
              <>
                <b>The street is quiet tonight</b>
                <span>No page is listed yet. Maybe the first is yours?</span>
                <div style={{ marginTop: 12 }}><Link className="btn b-shu sm" href="/make">Open my page</Link></div>
              </>
            ) : query ? (
              <>
                <b>No pages match &ldquo;{query.trim()}&rdquo;</b>
                <span>Try another word, or see every page.</span>
                <div style={{ marginTop: 12 }}><button className="btn sm" type="button" onClick={() => setQuery("")}>Clear the search</button></div>
              </>
            ) : (
              <>
                <b>No goals running right now</b>
                <span>Check back soon, or browse every page.</span>
                <div style={{ marginTop: 12 }}><button className="btn sm" type="button" onClick={() => setBy("loved")}>See all pages</button></div>
              </>
            )}
          </div>
        )}
        {list.slice(0, shown).map((c, i) => {
          const hue = THEMES.find((t) => t.key === c.theme)?.accent ?? "#e46a7f";
          return (
            <Link key={c.address} href={`/${c.handle}`} className="shop pg" data-p={c.theme} style={{ animationDelay: `${Math.min(i, 12) * 50}ms`, textDecoration: "none", color: "inherit" }}>
              <div className="top">
                <span className="rod" /><b /><b /><b className="cr" /><b /><b />
                <span className="hanko" style={{ background: hue }}>
                  {avatarSrc(c.avatar) ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={avatarSrc(c.avatar)} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" style={{ width: "100%", height: "100%", objectFit: "cover", borderRadius: "inherit" }} />
                  ) : c.handle.startsWith("g1") && c.name.startsWith("Page ") ? (
                    // A page with no name of its own gets the cat, not a letter from its address.
                    <Koban style={{ width: "100%" }} />
                  ) : (
                    [...c.name.trim()][0]?.toUpperCase() ?? "?"
                  )}
                </span>
              </div>
              <div className="bd">
                <h2>{c.name}</h2>
                <div className="h" title={`gno.land/u/${c.handle}`}>gno.land/u/{c.handle.startsWith("g1") ? `${c.handle.slice(0, 8)}…${c.handle.slice(-4)}` : c.handle}</div>
                <p>{c.bio || "A little page on gno.land."}</p>
                <div className="meta">
                  <span>{c.supporters} supporter{c.supporters === 1 ? "" : "s"}</span>
                  <span>{c.goalPct !== null ? `${c.goalPct}% to goal` : `${gnot(c.tippedUgnot)} GNOT received`}</span>
                </div>
              </div>
            </Link>
          );
        })}
      </div>
      {list.length > shown && (
        <div style={{ textAlign: "center", marginTop: 22 }}>
          <button className="btn sm" type="button" onClick={() => setShown((n) => n + STREET_STEP)}>
            Show more ({list.length - shown} more)
          </button>
        </div>
      )}
    </>
  );
}

/** The street when gno.land did not answer: said plainly, with a way to try again. */
export function StreetUnread() {
  const router = useRouter();
  return (
    <div className="empty" role="alert">
      <Koban face="worried" style={{ width: 110, margin: "0 auto 8px" }} />
      <b>gno.land isn&apos;t answering right now</b>
      <span>Noren couldn&apos;t read the street from the chain. The pages are safe on gno.land; try again in a moment.</span>
      <div style={{ marginTop: 12 }}><button className="btn b-shu sm" type="button" onClick={() => router.refresh()}>Try again</button></div>
    </div>
  );
}
