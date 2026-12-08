import { Suspense } from "react";
import type { Metadata } from "next";
import { Responses } from "@/components/forms/responses";

export const metadata: Metadata = { title: "Responses" };

export default function ResponsesPage({ params }: PageProps<"/forms/[id]/responses">) {
  return (
    <Suspense>
      <Responses params={params} />
    </Suspense>
  );
}
