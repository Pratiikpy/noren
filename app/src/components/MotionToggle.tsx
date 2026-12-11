"use client";

import { useEffect, useState } from "react";

const KEY = "noren.motion";

/**
 * Stops or restarts the site's animations (falling petals, the marquee, the
 * bobbing cat) for visitors who want stillness, whatever their system setting.
 */
export function MotionToggle() {
  const [off, setOff] = useState(false);
  useEffect(() => {
    let stored = false;
    try {
      stored = localStorage.getItem(KEY) === "off";
    } catch {
      /* storage can be unavailable; the toggle still works for this visit */
    }
    if (stored) {
      document.documentElement.dataset.motion = "off";
      Promise.resolve().then(() => setOff(true));
    }
  }, []);
  const toggle = () => {
    const next = !off;
    setOff(next);
    if (next) document.documentElement.dataset.motion = "off";
    else delete document.documentElement.dataset.motion;
    try {
      if (next) localStorage.setItem(KEY, "off");
      else localStorage.removeItem(KEY);
    } catch {
      /* not kept for the next visit */
    }
  };
  return (
    <button type="button" className="motion" aria-pressed={off} onClick={toggle}>
      {off ? "Play animations" : "Pause animations"}
    </button>
  );
}
