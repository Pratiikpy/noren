// What an owner's "alerts" signature is for (F17). The signed challenge names
// the action, and for a save it carries a hash of the exact switches and
// webhook, so a signature for one change can't be replayed as another. Used
// by Studio (browser) and the server, which hash the same text.

export type AlertAction = "save" | "telegram" | "telegram-off";

/** The exact text that is hashed for a save: sorted switches and the webhook (or keep/remove). */
export function savePayload(kinds: string[], discord: string | undefined): string {
  return JSON.stringify({ k: [...kinds].sort(), d: discord === undefined ? "keep" : discord === "" ? "remove" : discord });
}

/** The challenge's link field: the action, and for a save the first 16 hex of the payload's SHA-256. */
export function bindingFor(action: AlertAction, payloadSha256Hex?: string): string {
  return action === "save" ? `save-${(payloadSha256Hex ?? "").slice(0, 16)}` : action;
}

/** SHA-256 in hex, in the browser or on the server (WebCrypto exists in both). */
export async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}
