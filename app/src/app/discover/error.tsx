"use client";

import { ErrorView } from "@/components/ErrorView";

export default function DiscoverError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return <ErrorView reset={reset} what="the street" />;
}
