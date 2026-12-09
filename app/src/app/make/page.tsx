import type { Metadata } from "next";
import { Suspense } from "react";

import { Editor } from "@/components/editor/Editor";

export const metadata: Metadata = { title: "Open your page" };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

const one = (v: string | string[] | undefined) => (typeof v === "string" ? v : undefined);

async function EditorFromLink({ searchParams }: Props) {
  const q = await searchParams;
  return <Editor start={{ nymStem: one(q.name), theme: one(q.theme) }} />;
}

export default function MakePage({ searchParams }: Props) {
  return (
    <main className="view on">
      <Suspense fallback={<Editor />}>
        <EditorFromLink searchParams={searchParams} />
      </Suspense>
    </main>
  );
}
