"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense, useEffect, useRef, useState } from "react";

import { Koban } from "./Koban";
import { useModal } from "./useModal";
import { Icon } from "./Sprite";

type MenuItem = { href: string; icon: string; title: string; text: string; external?: boolean };

const PRODUCT: MenuItem[] = [
  { href: "/#l-blocks", icon: "link", title: "Links & paid links", text: "Everything you make, one tap away" },
  { href: "/#l-tips", icon: "matcha", title: "Tips", text: "Fans buy you a matcha, 0% fee" },
  { href: "/#l-goals", icon: "target", title: "Goals & wishlist", text: "All-or-nothing, refunds by code" },
  { href: "/#l-blocks", icon: "ema", title: "Ema wall", text: "A guestbook of little wishes" },
  { href: "/#l-tips", icon: "seal", title: "Supporter seals", text: "Fans wear your 応援 seal" },
  { href: "/studio", icon: "chart", title: "Studio", text: "Tips, fans, alerts in one place" },
];

const LEARN: MenuItem[] = [
  { href: "/#l-how", icon: "lantern", title: "How it works", text: "Open your page in three steps" },
  { href: "/#l-gno", icon: "home", title: "Why it stays yours", text: "Your namespace, your realm" },
  { href: "/#l-faq", icon: "book", title: "FAQ", text: "Costs, privacy, safety" },
  { href: "https://docs.gno.land", icon: "code", title: "gno.land docs", text: "The chain under your page", external: true },
];

function MenuLink({ item, onPick }: { item: MenuItem; onPick: () => void }) {
  const inner = (
    <>
      <span className="ti"><Icon name={item.icon} className="ib" /></span>
      <span><b>{item.title}</b><small>{item.text}</small></span>
    </>
  );
  return item.external ? (
    <a href={item.href} target="_blank" rel="noopener noreferrer">
      {inner}
      <span className="vh"> (opens in a new tab)</span>
    </a>
  ) : (
    <Link href={item.href} onClick={onPick}>{inner}</Link>
  );
}

function Dropdown({ label, items, small, children }: { label: string; items: MenuItem[]; small?: boolean; children?: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const panelId = `nav-${label.toLowerCase()}`;

  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    // Escape closes the panel and puts focus back on its button.
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpen(false);
      if (ref.current?.contains(document.activeElement)) button.current?.focus();
    };
    document.addEventListener("click", onDoc);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("click", onDoc);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const hover = (next: boolean) => {
    if (!window.matchMedia("(hover: hover)").matches) return;
    if (timer.current) clearTimeout(timer.current);
    if (next) setOpen(true);
    else timer.current = setTimeout(() => setOpen(false), 160);
  };

  return (
    <div
      ref={ref}
      className={`dd${open ? " open" : ""}`}
      onMouseEnter={() => hover(true)}
      onMouseLeave={() => hover(false)}
      // Tabbing out of the panel closes it, so it never covers the page behind.
      onBlur={(e) => !e.currentTarget.contains(e.relatedTarget as Node | null) && setOpen(false)}
    >
      <button ref={button} className="ddb" type="button" aria-expanded={open} aria-controls={panelId} onClick={() => setOpen((o) => !o)}>
        {label} <span aria-hidden="true">▾</span>
      </button>
      <div id={panelId} className={`mega${small ? " sm" : ""}`}>
        {items.map((it) => (
          <MenuLink key={it.title} item={it} onPick={() => setOpen(false)} />
        ))}
        {children}
      </div>
    </div>
  );
}

/** The nav; the current-page highlight needs the URL, which streams in. */
export function Nav() {
  return (
    <Suspense fallback={<NavView pathname="" />}>
      <NavWithPath />
    </Suspense>
  );
}

function NavWithPath() {
  return <NavView pathname={usePathname()} />;
}

function NavView({ pathname }: { pathname: string }) {
  const [scrolled, setScrolled] = useState(false);
  const [sheet, setSheet] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 20);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  const current = (href: string) => (pathname === href ? "page" : undefined);
  // On someone's page the page's own tip button is the one to press, so the
  // creator buttons step back there (audit UXF-23).
  const onAPage = !/^\/($|make|studio|discover|s\/)/.test(pathname);

  return (
    <>
      <nav className={`nav${scrolled ? " scrolled" : ""}`} aria-label="Main">
        <div className="nbar">
          <Link className="brand" href="/">
            <span className="cat"><Koban /></span>Noren<small lang="ja">暖簾</small>
          </Link>
          <div className="menu">
            <Dropdown label="Product" items={PRODUCT}>
              <div className="promo">
                <Koban face="wink" style={{ width: 80, display: "block" }} />
                <div><b>Open in 2 minutes</b><small>No name fee, one signature, about 1.6 GNOT of network fee and storage deposit.</small></div>
                <Link className="btn b-shu sm" href="/make">Start your page</Link>
              </div>
            </Dropdown>
            <Link href="/#l-templates">Templates</Link>
            <Link href="/discover" aria-current={current("/discover")}>Discover</Link>
            <Dropdown label="Learn" items={LEARN} small />
            <Link href="/#l-pricing">Pricing</Link>
          </div>
          <div className="right">
            {!onAPage && <Link className="btn sm login" href="/studio">Studio</Link>}
            <Link className={`btn sm cta-top${onAPage ? "" : " b-shu"}`} href="/make">Open my page</Link>
            <button className="burger" type="button" aria-label="Open menu" aria-expanded={sheet} onClick={() => setSheet(true)}>☰</button>
          </div>
        </div>
      </nav>
      {sheet && <MobileMenu onClose={() => setSheet(false)} />}
    </>
  );
}

/** The phone menu: a modal that takes focus, keeps Tab inside, closes on Escape and gives focus back. */
function MobileMenu({ onClose }: { onClose: () => void }) {
  const panel = useRef<HTMLDivElement>(null);
  useModal(panel, { onClose, canClose: true });
  return (
    <div className="msheet" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="pnl" role="dialog" aria-modal="true" aria-label="Menu" tabIndex={-1} ref={panel} onClick={(e) => (e.target as HTMLElement).closest("a") && onClose()}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <Link className="brand" href="/"><span className="cat"><Koban face="happy" /></span>Noren</Link>
          <button className="burger" type="button" aria-label="Close menu" style={{ display: "grid" }} onClick={onClose}>✕</button>
        </div>
        <h2 className="mh">Pages</h2>
        <Link className="it" href="/">Home <span aria-hidden="true">→</span></Link>
        <Link className="it" href="/nym-noren001">Example page <span aria-hidden="true">→</span></Link>
        <Link className="it" href="/make">Make yours <span aria-hidden="true">→</span></Link>
        <Link className="it" href="/discover">Discover <span aria-hidden="true">→</span></Link>
        <Link className="it" href="/studio">Studio <span aria-hidden="true">→</span></Link>
        <h2 className="mh">Learn</h2>
        <Link className="it" href="/#l-how">How it works <span aria-hidden="true">→</span></Link>
        <Link className="it" href="/#l-gno">Why it stays yours <span aria-hidden="true">→</span></Link>
        <Link className="it" href="/#l-pricing">Pricing <span aria-hidden="true">→</span></Link>
        <Link className="it" href="/#l-faq">FAQ <span aria-hidden="true">→</span></Link>
        <div style={{ display: "grid", gap: 10, marginTop: 22 }}>
          <Link className="btn b-shu" href="/make">Open my page</Link>
          <Link className="btn" href="/studio">Studio</Link>
        </div>
      </div>
    </div>
  );
}
