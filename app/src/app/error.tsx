"use client";

import { ErrorView } from "@/components/ErrorView";

export default function RouteError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return <ErrorView reset={reset} what="this screen" />;
}
