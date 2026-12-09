"use client";

// Koban, Noren's maneki-neko, ported from the prototype. Four faces, a waving
// paw, and eyes that can follow the pointer.

import { useEffect, useId, useRef } from "react";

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
  const raw = useId().replace(/[^a-zA-Z0-9]/g, "");
  const kb = `kb${raw}`, kk = `kk${raw}`, kg = `kg${raw}`;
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
      <svg viewBox="0 0 200 206">
        <defs>
          <radialGradient id={kb} cx=".38" cy=".3" r=".85">
            <stop offset="0" stopColor="#ffffff" />
            <stop offset=".65" stopColor="#fff8f1" />
            <stop offset="1" stopColor="#f3e0d2" />
          </radialGradient>
          <radialGradient id={kk} cx=".5" cy=".5" r=".5">
            <stop offset="0" stopColor="#ff9fb2" stopOpacity=".95" />
            <stop offset="1" stopColor="#ff9fb2" stopOpacity="0" />
          </radialGradient>
          <radialGradient id={kg} cx=".35" cy=".3" r=".8">
            <stop offset="0" stopColor="#fff2b8" />
            <stop offset=".6" stopColor="#f6c94a" />
            <stop offset="1" stopColor="#c48f14" />
          </radialGradient>
        </defs>
        <ellipse cx="100" cy="198" rx="62" ry="7" fill="#2a2440" opacity=".12" />
        <g className="body">
          <path d="M40 156 C40 118 62 104 100 104 C138 104 160 118 160 156 C160 184 138 194 100 194 C62 194 40 184 40 156Z" fill={`url(#${kb})`} stroke="#2a2440" strokeWidth="5" />
          <path d="M150 170 C176 168 182 146 170 136" fill="none" stroke="#2a2440" strokeWidth="10" strokeLinecap="round" />
          <path d="M150 170 C176 168 182 146 170 136" fill="none" stroke="#fff" strokeWidth="4" strokeLinecap="round" />
          <ellipse cx="128" cy="160" rx="21" ry="26" fill={`url(#${kg})`} stroke="#2a2440" strokeWidth="4" />
          <path d="M114 148 L142 148 M112 160 L144 160 M114 172 L142 172" stroke="#c48f14" strokeWidth="2.5" strokeLinecap="round" />
          <ellipse cx="121" cy="146" rx="4" ry="6" fill="#fff" opacity=".7" />
          <ellipse cx="146" cy="152" rx="13" ry="11" fill={`url(#${kb})`} stroke="#2a2440" strokeWidth="4" />
          <path d="M28 52 L30 14 L66 38Z" fill={`url(#${kb})`} stroke="#2a2440" strokeWidth="5" strokeLinejoin="round" />
          <path d="M36 44 L37 24 L56 37Z" fill="#ffb7c8" />
          <path d="M172 52 L170 14 L134 38Z" fill={`url(#${kb})`} stroke="#2a2440" strokeWidth="5" strokeLinejoin="round" />
          <path d="M164 44 L163 24 L144 37Z" fill="#ffb7c8" />
          <ellipse cx="100" cy="80" rx="74" ry="56" fill={`url(#${kb})`} stroke="#2a2440" strokeWidth="5" />
          <path d="M150 46 C156 40 164 42 166 50 C160 48 154 50 150 54Z" fill="#f6a23a" stroke="#2a2440" strokeWidth="3" />
          <path d="M40 52 C46 44 56 44 60 52 C54 50 46 52 42 58Z" fill="#2a2440" opacity=".85" />
          <ellipse cx="66" cy="56" rx="16" ry="8" fill="#fff" opacity=".9" transform="rotate(-24 66 56)" />
          <ellipse cx="60" cy="100" rx="15" ry="9" fill={`url(#${kk})`} />
          <ellipse cx="140" cy="100" rx="15" ry="9" fill={`url(#${kk})`} />
          <g stroke="#2a2440" strokeWidth="2.5" strokeLinecap="round" opacity=".5">
            <path d="M40 92 L22 88 M40 100 L22 102 M160 92 L178 88 M160 100 L178 102" />
          </g>
          <g className="face">
            <FaceMarks face={face} />
          </g>
          <path d="M58 124 Q100 140 142 124 L142 134 Q100 150 58 134Z" fill="#df4a3d" stroke="#2a2440" strokeWidth="3.5" strokeLinejoin="round" />
          <circle cx="100" cy="144" r="9" fill={`url(#${kg})`} stroke="#2a2440" strokeWidth="3.5" />
          <path d="M100 146 L100 151" stroke="#2a2440" strokeWidth="2.5" strokeLinecap="round" />
        </g>
      </svg>
      {/* The paw is its own layer over the body, in the same coordinates, so
          its beckon is an HTML transform the browser runs on the compositor;
          animating it inside the SVG restyled the whole page every frame. */}
      <span className="pawl">
        <svg viewBox="0 0 200 206">
          <path d="M44 150 C30 132 30 110 40 98 C50 88 66 94 66 110 C66 124 60 138 58 150Z" fill={`url(#${kb})`} stroke="#2a2440" strokeWidth="5" strokeLinejoin="round" />
          <path d="M42 104 C46 100 52 100 56 104" fill="none" stroke="#ffb7c8" strokeWidth="4" strokeLinecap="round" />
        </svg>
      </span>
      </span>
    </span>
  );
}
