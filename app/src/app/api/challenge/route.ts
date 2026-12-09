import { handle } from "@/server/http";
import { challenge } from "@/server/unlock";

/** The origin users see; NOREN_SITE_ORIGIN pins it behind a proxy. */
function site(req: Request): string {
  return process.env.NOREN_SITE_ORIGIN || new URL(req.url).origin;
}

/** Issues the exact text a wallet signs to store or open a paid link. */
export async function POST(req: Request) {
  // A fan opening a paid link draws on the unlock budget, an owner on the signed one.
  return handle(req, (b) => challenge(b.purpose, b.page, b.link, site(req), b.urlHash), (b) => (b.purpose === "reveal" ? "unlock" : "sign"));
}
