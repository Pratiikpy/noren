import type { ReactNode } from "react";

/** A link that leaves the site in a new tab, and says so to screen readers. */
export function Ext({ href, children, className }: { href: string; children: ReactNode; className?: string }) {
  return (
    <a href={href} className={className} target="_blank" rel="noopener noreferrer">
      {children}
      <span aria-hidden="true"> ↗</span>
      <span className="vh"> (opens in a new tab)</span>
    </a>
  );
}
