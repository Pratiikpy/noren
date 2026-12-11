"use client";

// Keyboard behaviour for every modal (the pay sheets, the publish dialog):
// focus moves into the modal when it opens and stays inside it (Tab and
// Shift+Tab cycle), Escape closes it unless it is busy, and focus goes back
// to whatever opened it when it closes.

import { useEffect, useRef, type RefObject } from "react";

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function useModal(box: RefObject<HTMLElement | null>, opts: { onClose: () => void; canClose: boolean }) {
  // The latest close rule, read by one listener that lives as long as the modal.
  const latest = useRef(opts);
  useEffect(() => {
    latest.current = opts;
  });

  useEffect(() => {
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    box.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      const el = box.current;
      if (!el) return;
      if (e.key === "Escape" && latest.current.canClose) {
        e.preventDefault();
        latest.current.onClose();
        return;
      }
      if (e.key !== "Tab") return;
      const items = [...el.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((x) => x.offsetParent !== null || x === document.activeElement);
      if (items.length === 0) {
        e.preventDefault();
        el.focus();
        return;
      }
      const first = items[0];
      const last = items[items.length - 1];
      const at = document.activeElement;
      if (e.shiftKey && (at === first || at === el || !el.contains(at))) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && (at === last || !el.contains(at))) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    // When the control that had focus disappears (Connect turns into the
    // wallet line, Send into the receipt, an error replaces a form), browsers
    // drop focus to the page body without an event. Bring it back to the
    // dialog, which announces its name, instead of losing the reader's place.
    const keep = new MutationObserver(() => {
      const el = box.current;
      if (el && el.isConnected && (document.activeElement === document.body || document.activeElement === null)) el.focus({ preventScroll: true });
    });
    if (box.current) keep.observe(box.current, { childList: true, subtree: true });
    return () => {
      keep.disconnect();
      document.removeEventListener("keydown", onKey);
      if (opener && document.contains(opener)) opener.focus();
    };
  }, [box]);
}
