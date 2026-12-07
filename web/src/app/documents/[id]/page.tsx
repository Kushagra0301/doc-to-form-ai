import { Suspense } from "react";
import type { Metadata } from "next";
import { DocumentView } from "@/components/documents/document-view";

export const metadata: Metadata = { title: "Document" };

// The id is only known at request time, so reading it sits inside Suspense (Cache Components rule).
// The client component unwraps the params promise with use().
export default function DocumentPage({ params }: PageProps<"/documents/[id]">) {
  return (
    <Suspense>
      <DocumentView params={params} />
    </Suspense>
  );
}
