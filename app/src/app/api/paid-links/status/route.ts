import { handle } from "@/server/http";
import { status } from "@/server/unlock";

/** Whether a paid link can be delivered as it is on chain now (checked before paying). */
export async function POST(req: Request) {
  return handle(req, (b) => status(b.page, b.link), "read");
}
