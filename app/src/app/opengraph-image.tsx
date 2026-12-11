import { genericCard } from "@/server/share-card";

// The site's own preview card: the fixed Noren card, rendered once per process.
export const alt = "Noren 暖簾: your little page on gno.land";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function Image() {
  return genericCard();
}
