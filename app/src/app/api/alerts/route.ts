import { alertStatus, saveAlerts, telegramLink, telegramOff } from "@/server/alerts";
import { ServiceError } from "@/server/errors";
import { handle } from "@/server/http";

/**
 * Alerts (F17). "status" reads a page's switches; "save", "telegram" and
 * "telegram-off" need a signed challenge (purpose "alerts") from the owner.
 */
export async function POST(req: Request) {
  return handle(req, (b) => {
    switch (b.action) {
      case "status":
        return alertStatus(b.page);
      case "save":
        return saveAlerts(b.proof, b.kinds, b.discord);
      case "telegram":
        return telegramLink(b.proof);
      case "telegram-off":
        return telegramOff(b.proof);
      default:
        throw new ServiceError(400, "Unknown action.");
    }
  }, (b) => (b.action === "status" ? "read" : "sign"));
}
