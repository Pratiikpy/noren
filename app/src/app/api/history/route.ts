import { history } from "@/server/history";
import { handle } from "@/server/http";

/** A page's history from the indexer, checked against the chain (Studio, F22). */
export async function POST(req: Request) {
  return handle(req, (b) => history(b.page), "read");
}
