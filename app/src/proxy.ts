import { NextResponse, type NextRequest } from "next/server";

// A page lives at /<gno.land name> or /<g1 address>. Anything else in that
// position can never be a page, so it gets a real 404 here, before the page
// starts streaming. (A well-formed name that has no page is only known after
// a chain read, so the page itself shows "not found" with a noindex tag; see
// node_modules/next/dist/docs, loading.md, "Status codes".)

/** gno.land's own name rule, r/sys/users reName, with its 64-character cap. */
const NAME = /^[a-z][a-z0-9]*([_-][a-z0-9]+)*$/;
const ADDRESS = /^g1[02-9ac-hj-np-z]{38}$/;

export function isPageHandle(handle: string): boolean {
  return (handle.length <= 64 && NAME.test(handle)) || ADDRESS.test(handle);
}

export function proxy(request: NextRequest) {
  let handle = "";
  try {
    handle = decodeURIComponent(request.nextUrl.pathname.slice(1));
  } catch {
    // A broken percent-encoding can't be a page.
  }
  if (isPageHandle(handle)) return NextResponse.next();
  // No route matches this path, so Next renders app/not-found.tsx with a 404.
  return NextResponse.rewrite(new URL("/_/not-a-page", request.url));
}

export const config = {
  // One path segment, no dot (files), not Next's own or API routes.
  matcher: ["/((?!_next|api|_)[^/.]+)"],
};
