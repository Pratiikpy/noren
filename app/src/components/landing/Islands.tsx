"use client";

// The interactive parts of the landing page. Everything else on it is static
// and rendered on the server.

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";

import { Koban } from "@/components/Koban";
import { PageCard } from "@/components/PageCard";
import { Icon } from "@/components/Sprite";
import { burstFrom } from "@/components/Toast";
import { THEMES } from "@/lib/gno";

import { TEMPLATES, tryCard } from "./templates";

/** The nym stem a visitor typed: letters only, at most 13 (gno.land's rule). */
function stemOf(raw: string): string {
  return raw.toLowerCase().replace(/[^a-z]/g, "").slice(0, 13);
}

const MOTION_QUERY = "(prefers-reduced-motion: reduce)";

/** True when the visitor asked for less motion. The server assumes so, so
 *  nothing animates before the page knows. */
function useReducedMotion(): boolean {
  return useSyncExternalStore(
    (cb) => {
      const m = window.matchMedia(MOTION_QUERY);
      m.addEventListener("change", cb);
      return () => m.removeEventListener("change", cb);
    },
    () => window.matchMedia(MOTION_QUERY).matches,
    () => true,
  );
}

/**
 * Mounts decorative previews only when they come near the screen. Until then
 * a placeholder of the same size holds their place, so the first paint skips
 * their DOM and React skips hydrating them, with no layout shift.
 */
function WhenNear({ children, minHeight }: { children: React.ReactNode; minHeight?: number }) {
  const box = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false);
  useEffect(() => {
    const el = box.current;
    if (!el || near) return;
    const io = new IntersectionObserver(([e]) => e.isIntersecting && setNear(true), { rootMargin: "600px 0px" });
    io.observe(el);
    return () => io.disconnect();
  }, [near]);
  return <div ref={box} style={near ? undefined : { minHeight }}>{near && children}</div>;
}

export function ClaimForm({ ink = false }: { ink?: boolean }) {
  const router = useRouter();
  const [value, setValue] = useState("");
  return (
    <form
      className="claim"
      onSubmit={(e) => {
        e.preventDefault();
        const stem = stemOf(value);
        router.push(stem ? `/make?name=${stem}` : "/make");
      }}
    >
      <label className="field">
        <span>gno.land/u/nym-</span>
        <input value={value} onChange={(e) => setValue(stemOf(e.target.value))} placeholder="hanamori" aria-label="Choose your name" maxLength={13} autoComplete="off" spellCheck={false} />
      </label>
      <button className={`btn ${ink ? "b-ink" : "b-shu"}`} type="submit">Start my page</button>
    </form>
  );
}

/** The shop front: the curtain sways, then parts to show a page. */
export function HeroScene() {
  const reduced = useReducedMotion();
  const [parted, setParted] = useState(false);
  const phone = useRef<HTMLDivElement>(null);
  const hana = TEMPLATES[0].data;
  const open = reduced || parted;

  useEffect(() => {
    if (reduced) return;
    let burst: ReturnType<typeof setTimeout>;
    const t = setTimeout(() => {
      setParted(true);
      burst = setTimeout(() => burstFrom(phone.current, 14), 600);
    }, 1200);
    return () => {
      clearTimeout(t);
      clearTimeout(burst);
    };
  }, [reduced]);

  return (
    <div className={`scene ${open ? "open" : "sway"}`}>
      <div className="ground" />
      <div className="beam" />
      <div className="noren" aria-hidden="true"><i><span>暖</span></i><i><span>簾</span></i><i className="c"><span>猫</span></i><i><span>の</span></i><i><span>店</span></i></div>
      <div className="ph" ref={phone}>
        <div className="phone"><div className="screen" style={{ height: 520 }}><div className="notch" /><div className="scroll" inert><PageCard data={hana} /></div></div></div>
      </div>
      <button type="button" className="cat koban-tap" aria-label="Koban the cat says hello" onClick={(e) => burstFrom(e.currentTarget, 10)} style={{ background: "none", border: 0, padding: 0 }}>
        <Koban track />
      </button>
      <div className="say"><span lang="ja">いらっしゃい!</span><br />Come on in!</div>
      <div className="seal" aria-hidden="true">応援<br />中</div>
      <span className="sample-tag" style={{ position: "absolute", right: "4%", top: "4%", zIndex: 6 }}>Example page</span>
    </div>
  );
}

export function Petals() {
  if (useReducedMotion()) return null;
  return (
    <div id="petals" aria-hidden="true">
      {Array.from({ length: 8 }, (_, k) => (
        // The animated element is an HTML span, so the browser runs the fall on
        // the compositor; animating the svg itself would restyle the page every frame.
        <span key={k} className="fall" style={{ left: `${k * 12 + 3}%`, top: -40, animationDuration: `${10 + (k % 4) * 2}s`, animationDelay: `-${k * 1.4}s` }}>
          <svg viewBox="0 0 40 40" width="22" height="22"><use href="#petal" /></svg>
        </span>
      ))}
    </div>
  );
}

export function Gallery() {
  return (
    <div className="gal">
      {TEMPLATES.map((t) => (
        <div className="tp" key={t.theme}>
          <div className="phone"><div className="screen"><div className="notch" /><div className="scroll" inert><WhenNear minHeight={480}><PageCard data={t.data} /></WhenNear></div></div></div>
          <b>{t.label}</b>
          <small>an example page, like {t.data.name}&apos;s</small>
          <Link className="btn sm" href={`/make?theme=${t.theme}`} aria-label={`Use this curtain: ${t.label}`}>Use this curtain</Link>
        </div>
      ))}
    </div>
  );
}

export function TryIt() {
  const [name, setName] = useState("Hana Mori");
  const [theme, setTheme] = useState("sakura");
  const preview = useRef<HTMLDivElement>(null);
  const stem = stemOf(name);
  const href = `/make?theme=${theme}${stem ? `&name=${stem}` : ""}`;
  return (
    <div className="try">
      <div className="tb">
        <h3><Icon name="sparkle" />Try it right here</h3>
        <label className="f">Your name<input className="inp" value={name} maxLength={24} onChange={(e) => setName(e.target.value)} /></label>
        <div className="f">Curtain</div>
        <div className="dots" role="group" aria-label="Curtain colour">
          {THEMES.map((t) => (
            <button
              key={t.key}
              type="button"
              aria-pressed={theme === t.key}
              aria-label={t.name}
              style={{ background: t.wave }}
              onClick={() => {
                setTheme(t.key);
                burstFrom(preview.current?.querySelector(".av") ?? null, 8);
              }}
            />
          ))}
        </div>
        <Link className="btn b-shu" href={href} style={{ marginTop: 18 }}>Keep going in the editor</Link>
      </div>
      <div className="tb" style={{ background: "var(--washi)" }}>
        <h3>Your page, live</h3>
        <div className="mini" ref={preview} inert><WhenNear minHeight={520}><PageCard data={tryCard(name, theme)} /></WhenNear></div>
      </div>
    </div>
  );
}

/** A number that counts up, and a bar that fills, when scrolled into view. */
export function GoalDemo({ raised, target, backers, days }: { raised: number; target: number; backers: number; days: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const reduced = useReducedMotion();
  const [counted, setCounted] = useState(0);
  const shown = reduced ? raised : counted;
  useEffect(() => {
    const el = ref.current;
    if (!el || reduced) return;
    let raf = 0;
    const io = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) return;
      io.disconnect();
      const start = performance.now();
      const step = (t: number) => {
        const p = Math.min(1, (t - start) / 1100);
        setCounted(Math.round(raised * (1 - Math.pow(1 - p, 3))));
        if (p < 1) raf = requestAnimationFrame(step);
      };
      raf = requestAnimationFrame(step);
    }, { threshold: 0.5 });
    io.observe(el);
    return () => {
      io.disconnect();
      cancelAnimationFrame(raf);
    };
  }, [raised, reduced]);
  return (
    <div className="card" ref={ref} style={{ left: "4%", top: "8%", width: "86%", transform: "rotate(-2deg)" }}>
      <h4>New drawing tablet</h4>
      <div className="big">{shown} <small style={{ fontSize: 18, color: "var(--ink3)" }}>/ {target} GNOT</small></div>
      <span className="bar" style={{ margin: "12px 0 8px" }}><i style={{ width: `${(shown / target) * 100}%` }} /></span>
      <div style={{ display: "flex", justifyContent: "space-between", fontWeight: 600, fontSize: 14, color: "var(--ink2)" }}>
        <span>{backers} backers</span><span>{days} days left</span>
      </div>
    </div>
  );
}
