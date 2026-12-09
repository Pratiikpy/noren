import { handle } from "@/server/http";
import { reveal } from "@/server/unlock";

/** Returns a paid link's URL to its owner or to a wallet that paid for it. */
export async function POST(req: Request) {
  return handle(req, (b) => reveal(b.proof), "unlock");
}
