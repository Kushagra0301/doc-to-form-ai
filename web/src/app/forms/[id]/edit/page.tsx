import { Suspense } from "react";
import type { Metadata } from "next";
import { FormEditor } from "@/components/editor/form-editor";

export const metadata: Metadata = { title: "Review form" };

export default function EditFormPage({ params }: PageProps<"/forms/[id]/edit">) {
  return (
    <Suspense>
      <FormEditor params={params} />
    </Suspense>
  );
}
