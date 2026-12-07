import type { Metadata } from "next";
import { UploadDocument } from "@/components/documents/upload";

export const metadata: Metadata = { title: "Upload document" };

export default function UploadPage() {
  return <UploadDocument />;
}
