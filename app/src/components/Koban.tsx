"use client";

// Koban, Noren's maneki-neko, ported from the prototype. Four faces, a waving
// paw, and eyes that can follow the pointer.

import { useEffect, useRef } from "react";

export type Face = "normal" | "happy" | "wink" | "worried";

function FaceMarks({ face }: { face: Face }) {
  switch (face) {
    case "happy":
      return (
        <>
          <path d="M69 87 Q78 74 87 87 M113 87 Q122 74 131 87" fill="none" stroke="#2a2440" strokeWidth="5" strokeLinecap="round" />
          <path d="M89 98 Q100 118 111 98Z" fill="#df4a3d" stroke="#2a2440" strokeWidth="3.5" strokeLinejoin="round" />
          <path d="M95 107 Q100 111 105 107" fill="#ff9aa9" />
        </>
      );
    case "wink":
      return (
        <>
          <ellipse cx="78" cy="84" rx="7.5" ry="9.5" fill="#2a2440" />
          <circle cx="80.5" cy="80" r="2.8" fill="#fff" />
          <path d="M113 86 Q122 76 131 86" fill="none" stroke="#2a2440" strokeWidth="5" strokeLinecap="round" />
          <path d="M90 99 Q100 110 110 99" fill="none" stroke="#2a2440" strokeWidth="4" strokeLinecap="round" />
        </>
      );
    case "worried":
      return (
        <>
          <path d="M66 70 L86 75 M134 70 L114 75" stroke="#2a2440" strokeWidth="4" strokeLinecap="round" />
          <ellipse cx="78" cy="86" rx="6.5" ry="8" fill="#2a2440" />
          <ellipse cx="122" cy="86" rx="6.5" ry="8" fill="#2a2440" />
          <path d="M93 105 Q100 98 107 105" fill="none" stroke="#2a2440" strokeWidth="3.5" strokeLinecap="round" />
          <path d="M146 58 C143 66 140 71 145 74 C150 75 152 69 146 58Z" fill="#bfe3ff" stroke="#2a2440" strokeWidth="2.5" />
        </>
      );
    default:
      return (
        <>
          <g className="eyes">
            <ellipse cx="78" cy="84" rx="7.5" ry="9.5" fill="#2a2440" />
            <ellipse cx="122" cy="84" rx="7.5" ry="9.5" fill="#2a2440" />
            <circle cx="80.5" cy="80" r="2.8" fill="#fff" />
            <circle cx="124.5" cy="80" r="2.8" fill="#fff" />
          </g>
          <path d="M91 99 Q95.5 105 100 99 Q104.5 105 109 99" fill="none" stroke="#2a2440" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />
        </>
      );
  }
}

type KobanProps = {
  face?: Face;
  /** Eyes follow the pointer (normal face only). */
  track?: boolean;
  /** Bumps to replay the hop animation. */
  hop?: number;
  className?: string;
  style?: React.CSSProperties;
};

export function Koban({ face = "normal", track = false, hop = 0, className, style }: KobanProps) {
  const root = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    if (!track || face !== "normal") return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const onMove = (e: PointerEvent) => {
      const el = root.current;
      const eyes = el?.querySelector(".eyes");
      if (!el || !eyes || !el.offsetParent) return;
      const r = el.getBoundingClientRect();
      const dx = Math.max(-1, Math.min(1, (e.clientX - (r.left + r.width / 2)) / 400));
      const dy = Math.max(-1, Math.min(1, (e.clientY - (r.top + r.height / 2)) / 400));
      eyes.setAttribute("transform", `translate(${dx * 6} ${dy * 4})`);
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    return () => window.removeEventListener("pointermove", onMove);
  }, [track, face]);

  useEffect(() => {
    const k = root.current;
    if (!hop || !k) return;
    k.classList.remove("hop");
    void k.offsetWidth;
    k.classList.add("hop");
  }, [hop]);

  return (
    <span ref={root} className={`koban${className ? ` ${className}` : ""}`} style={style} aria-hidden="true">
      <span className="kb">
      {/* The body and paw are drawn once per page, in the sprite (Sprite.tsx);
          only the face is inline, so the eyes can follow the pointer. */}
      <svg viewBox="0 0 200 206">
        <use href="#koban-body" />
        <g className="face">
          <FaceMarks face={face} />
        </g>
      </svg>
      {/* The paw is its own layer over the body, in the same coordinates, so
          its beckon is an HTML transform the browser runs on the compositor;
          animating it inside the SVG restyled the whole page every frame. */}
      <span className="pawl">
        <svg viewBox="0 0 200 206">
          <use href="#koban-paw" />
        </svg>
      </span>
      </span>
    </span>
  );
}
