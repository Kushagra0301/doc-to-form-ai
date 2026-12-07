import type { Metadata } from "next";
import { DocumentList } from "@/components/lists";

export const metadata: Metadata = { title: "Documents" };

export default function DocumentsPage() {
  return <DocumentList />;
}
