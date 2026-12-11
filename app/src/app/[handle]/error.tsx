"use client";

import { useParams } from "next/navigation";

import { ErrorView } from "@/components/ErrorView";

export default function PageError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const { handle } = useParams<{ handle: string }>();
  return <ErrorView reset={reset} what="this page" gnowebPath={handle ? `/u/${decodeURIComponent(handle)}` : ""} />;
}
