import { connection } from "next/server";

import { CARD_SIZE, shareCard } from "@/server/share-card";

export const alt = "A Noren page on gno.land";
export const size = CARD_SIZE;
export const contentType = "image/png";

/** The page's share card, read from the chain when it is asked for. */
export default async function Image({ params }: { params: Promise<{ handle: string }> }) {
  await connection();
  const { handle } = await params;
  return shareCard(decodeURIComponent(handle));
}
