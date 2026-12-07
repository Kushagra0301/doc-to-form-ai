import Link from "next/link";
import { FilePlus2 } from "lucide-react";
import { Button } from "@/components/ui/button";

// Home. Step 4 of the UI plan fills this with recent documents and forms.
export default function HomePage() {
  return (
    <div className="mx-auto max-w-5xl px-6 py-10">
      <h1 className="text-2xl font-semibold">Turn documents into forms</h1>
      <p className="mt-2 max-w-[60ch] text-ink-2">
        Upload a Word or PDF document. AI reads it and suggests sections, fields and controls. You review every
        suggestion, then publish a working form.
      </p>
      <Button asChild size="lg" className="mt-6">
        <Link href="/documents/new">
          <FilePlus2 />
          Upload document
        </Link>
      </Button>
    </div>
  );
}
