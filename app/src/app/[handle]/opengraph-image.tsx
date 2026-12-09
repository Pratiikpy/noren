import { headers } from "next/headers";
import { connection } from "next/server";

import { overLimit } from "@/server/http";
import { CARD_SIZE, genericCard, shareCard } from "@/server/share-card";

export const alt = "A Noren page on gno.land";
export const size = CARD_SIZE;
export const contentType = "image/png";

/**
 * The page's share card, read from the chain when it is asked for. A client
 * over the read limit, or a handle that isn't valid text, gets the fixed Noren
 * card, which is already in memory.
 */
export default async function Image({ params }: { params: Promise<{ handle: string }> }) {
  await connection();
  const { handle } = await params;
  if (overLimit("read", (await headers()).get("x-forwarded-for"))) return genericCard();
  let decoded: string;
  try {
    decoded = decodeURIComponent(handle);
  } catch {
    return genericCard();
  }
  return shareCard(decoded);
}
