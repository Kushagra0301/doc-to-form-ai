"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArrowRight, FilePlus2 } from "lucide-react";
import { api } from "@/lib/api";
import { errorText, keys } from "@/lib/queries";
import type { FormDefinition } from "@/lib/form-schema";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/inputs";

// Building a form by hand: name it, and the same editor used to review AI drafts opens with one
// empty section. Nothing is created until the button is pressed, so visiting the page leaves no
// empty drafts behind.
export function NewForm() {
  const router = useRouter();
  const qc = useQueryClient();
  const [title, setTitle] = useState("");
  const [busy, setBusy] = useState(false);

  async function start(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    const definition: FormDefinition = {
      title: title.trim() || "Untitled form",
      description: null,
      sections: [{ id: "section_1", title: "Section 1", fields: [] }],
    };
    try {
      const created = await api.createForm(definition, null);
      qc.invalidateQueries({ queryKey: keys.forms });
      router.push(`/forms/${created.id}/edit`);
    } catch (err) {
      toast.error("Couldn't create the form", { description: errorText(err) });
      setBusy(false);
    }
  }

  return (
    <div>
      <PageHeader title="Build a form" description="Start from an empty form and add the questions yourself, in the same editor used to review AI drafts." />
      <div className="px-4 py-6 sm:px-6 lg:px-9 lg:py-8">
        <form onSubmit={start} className="max-w-xl rounded-[var(--radius-card)] border border-rule bg-surface p-6">
          <Label htmlFor="new-title">Form name</Label>
          <Input
            id="new-title"
            autoFocus
            className="mt-1.5"
            placeholder="Untitled form"
            value={title}
            maxLength={200}
            onChange={(e) => setTitle(e.target.value)}
          />
          <p className="mt-1.5 text-[12px] text-ink-2">You can change it later. The form stays a draft until you publish it.</p>
          <Button type="submit" className="mt-5" loading={busy}>
            Start building
            {!busy && <ArrowRight />}
          </Button>
        </form>

        <p className="mt-6 flex max-w-xl items-center gap-2 text-[13px] text-ink-2">
          <FilePlus2 className="size-4 shrink-0" />
          <span>
            Have the form as a Word or PDF file?{" "}
            <Link href="/documents/new" className="font-medium text-ink underline underline-offset-[3px]">
              Upload it
            </Link>{" "}
            and AI drafts it for you.
          </span>
        </p>
      </div>
    </div>
  );
}
