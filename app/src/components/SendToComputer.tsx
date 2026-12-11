"use client";

// On a phone, where the Adena extension cannot run, the next step is a
// computer: this hands the link to the phone's own share sheet (mail, chat,
// notes), or copies it where sharing is not offered (audit UXC-8).

import { toast } from "./Toast";

type Props = {
  /** Builds the link when pressed, so it carries what is on screen at that moment. */
  link: () => string;
  label?: string;
  title: string;
};

export function SendToComputer({ link, label = "Send to my computer", title }: Props) {
  async function handleSend() {
    const url = link();
    if (typeof navigator.share === "function") {
      try {
        await navigator.share({ title, url });
        return;
      } catch (e) {
        // Closing the share sheet is a choice, not a failure.
        if (e instanceof DOMException && e.name === "AbortError") return;
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      toast("Link copied. Open it on your computer.");
    } catch {
      toast("This browser would not share or copy the link. Copy it from the address bar.", "worried");
    }
  }

  return (
    <button className="btn b-shu sm" type="button" onClick={handleSend}>
      {label}
    </button>
  );
}
