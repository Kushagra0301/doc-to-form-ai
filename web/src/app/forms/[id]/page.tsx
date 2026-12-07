import { Suspense } from "react";
import type { Metadata } from "next";
import { FormFill } from "@/components/forms/form-fill";

export const metadata: Metadata = { title: "Form" };

export default function FormPage({ params }: PageProps<"/forms/[id]">) {
  return (
    <Suspense>
      <FormFill params={params} />
    </Suspense>
  );
}
