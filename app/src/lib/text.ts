// Text the hub stored was escaped once with sanitize.InlineText (ADR-11),
// which backslash-escapes these characters: \ * _ [ ] ( ) ~ > - + . ! ` # < &
// (gno.land/p/nt/markdown/sanitize/v0), and noren/v2's Text also escapes $ so
// gnoweb draws no math. The app shows that text as plain React text, which
// the browser escapes again, so it only removes the markdown escapes.

const ESCAPED = /\\([\\*_[\]()~>\-+.!`#<&$])/g;

export function md(s: string): string {
  return s.replace(ESCAPED, "$1");
}

/**
 * A page's name as it fits in a sentence or on a button ("Buy Hana Mori a
 * matcha"). The whole name is used, never one word of it; a wallet address
 * or a very long name becomes "them".
 */
export function callName(name: string): string {
  const n = name.trim();
  return n === "" || n.length > 24 || /^g1[a-z0-9]{6,}/.test(n) || n.includes("…") ? "them" : n;
}

/** How long ago a block was, in words a visitor understands ("about 3 days"). */
export function aboutBlocks(blocks: number, blockSeconds: number): string {
  const s = Math.max(0, blocks) * blockSeconds;
  if (s < 5400) return `about ${Math.max(1, Math.round(s / 60))} min`;
  if (s < 36 * 3600) return `about ${Math.round(s / 3600)} hours`;
  return `about ${Math.round(s / 86_400)} days`;
}
