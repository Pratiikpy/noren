"use client";

// An unpublished draft, kept in this browser so a reload or a closed tab does
// not lose it (PRD F4). It is a convenience for this viewer only: nothing
// here is trusted or sent anywhere, and the page works the same when the
// browser refuses storage (private windows, blocked site data).

import type { Draft } from "./draft";

export type SavedDraft = { draft: Draft; savedAt: number };

const PREFIX = "noren:draft:";
/** A draft older than this is dropped rather than offered back. */
const KEEP_MS = 30 * 24 * 60 * 60 * 1000;

function keyFor(address: string): string {
  return PREFIX + (address || "new");
}

export function saveDraft(address: string, draft: Draft): void {
  try {
    localStorage.setItem(keyFor(address), JSON.stringify({ draft, savedAt: Date.now() } satisfies SavedDraft));
  } catch {
    /* storage refused: the draft simply is not kept */
  }
}

export function loadDraft(address: string): SavedDraft | null {
  try {
    const raw = localStorage.getItem(keyFor(address));
    if (!raw) return null;
    const v = JSON.parse(raw) as Partial<SavedDraft>;
    if (!v || typeof v.savedAt !== "number" || !v.draft || typeof v.draft !== "object") return null;
    if (Date.now() - v.savedAt > KEEP_MS) {
      clearDraft(address);
      return null;
    }
    return { draft: v.draft as Draft, savedAt: v.savedAt };
  } catch {
    return null;
  }
}

export function clearDraft(address: string): void {
  try {
    localStorage.removeItem(keyFor(address));
  } catch {
    /* nothing to clear */
  }
}
