// Whether this browser is a phone or a tablet. Adena, the wallet Noren signs
// with, is a browser extension for desktop Chrome, Brave and Firefox (its own
// docs, 2026-12-11: the phone app is "soon available"), so on a phone the app
// offers to send the page to a computer instead of pointing at an extension
// that cannot be installed there (audit UXC-8).

/** Pure, for tests: a phone or tablet user agent, or an iPad that reports a Mac one. */
export function isMobileUA(ua: string, maxTouchPoints: number): boolean {
  if (/Android|iPhone|iPad|iPod|Mobile|Silk|Kindle|Opera Mini|IEMobile/i.test(ua)) return true;
  // iPadOS asks for desktop sites with a Mac user agent; no Mac has a touch screen.
  return /Macintosh/.test(ua) && maxTouchPoints > 1;
}

/** In the browser only: false during server rendering. */
export function onMobile(): boolean {
  if (typeof navigator === "undefined") return false;
  return isMobileUA(navigator.userAgent, navigator.maxTouchPoints ?? 0);
}
