"use client";

// One toast at a time, with Koban's face, plus the sakura petal burst.

import { useSyncExternalStore } from "react";

import { Koban, type Face } from "./Koban";

/** A link the toast offers, e.g. to install the wallet. */
export type ToastLink = { href: string; label: string };

type ToastState = { text: string; face: Face; id: number; link?: ToastLink } | null;

let current: ToastState = null;
let timer: ReturnType<typeof setTimeout> | null = null;
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((l) => l());
}

/** Shows a toast. One with a link stays longer, so there is time to follow it. */
export function toast(text: string, face: Face = "happy", link?: ToastLink) {
  current = { text, face, id: Date.now(), link };
  emit();
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => {
    current = null;
    emit();
  }, link ? 9000 : 3200);
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}

export function Toaster() {
  const t = useSyncExternalStore(subscribe, () => current, () => null);
  return (
    <div className={`toast${t ? " on" : ""}`} role="status" aria-live="polite">
      {t && (
        <>
          <span data-koban=""><Koban face={t.face} /></span>
          <span>
            {t.text}
            {t.link && (
              <>
                {" "}
                <a href={t.link.href} target="_blank" rel="noopener noreferrer">{t.link.label}</a>
              </>
            )}
          </span>
        </>
      )}
    </div>
  );
}

/** Sakura petals bursting from a point on the screen. */
export function burst(x: number, y: number, n = 12) {
  if (typeof window === "undefined" || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  for (let i = 0; i < n; i++) {
    const p = document.createElement("span");
    p.className = "burst";
    const a = (Math.PI * 2 * i) / n + Math.random() * 0.4;
    const d = 60 + Math.random() * 70;
    p.style.left = `${x}px`;
    p.style.top = `${y}px`;
    p.style.setProperty("--dx", `${Math.cos(a) * d}px`);
    p.style.setProperty("--dy", `${Math.sin(a) * d - 30}px`);
    p.style.setProperty("--r", `${Math.random() * 540 - 270}deg`);
    p.innerHTML = '<svg viewBox="0 0 40 40"><use href="#petal"/></svg>';
    document.body.appendChild(p);
    setTimeout(() => p.remove(), 1100);
  }
}

export function burstFrom(el: Element | null, n = 12) {
  if (!el) return;
  const r = el.getBoundingClientRect();
  burst(r.left + r.width / 2, r.top + r.height / 2, n);
}
