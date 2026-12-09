import type { Metadata } from "next";

import { Editor } from "@/components/editor/Editor";

export const metadata: Metadata = { title: "Open your page" };

export default function MakePage() {
  return (
    <main className="view on">
      <Editor />
    </main>
  );
}
