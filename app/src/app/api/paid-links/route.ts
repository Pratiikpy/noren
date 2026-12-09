import { handle } from "@/server/http";
import { setLink } from "@/server/unlock";

/** The owner stores a paid link's URL; returns the hash to put on chain. */
export async function POST(req: Request) {
  return handle(req, (b) => setLink(b.proof, b.url));
}
