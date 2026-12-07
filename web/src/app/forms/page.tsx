import type { Metadata } from "next";
import { FormList } from "@/components/lists";

export const metadata: Metadata = { title: "Forms" };

export default function FormsPage() {
  return <FormList />;
}
