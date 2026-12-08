import type { Metadata } from "next";
import { NewForm } from "@/components/editor/new-form";

export const metadata: Metadata = { title: "Build a form" };

export default function NewFormPage() {
  return <NewForm />;
}
