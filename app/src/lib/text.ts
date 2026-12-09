// Text the hub stored was escaped once with sanitize.InlineText (ADR-11),
// which backslash-escapes these characters: \ * _ [ ] ( ) ~ > - + . ! ` # < &
// (gno.land/p/nt/markdown/sanitize/v0). The app shows that text as plain
// React text, which the browser escapes again, so it only removes the
// markdown escapes.

const ESCAPED = /\\([\\*_[\]()~>\-+.!`#<&])/g;

export function md(s: string): string {
  return s.replace(ESCAPED, "$1");
}
