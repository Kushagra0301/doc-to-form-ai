"use client";

import { useState } from "react";
import { Dialog } from "radix-ui";
import { CircleAlert, Sparkles, X } from "lucide-react";
import { api } from "@/lib/api";
import { errorText } from "@/lib/queries";
import { CONTROLS } from "@/lib/controls";
import { useEditor } from "@/lib/editor-store";
import type { FormSection } from "@/lib/form-schema";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/inputs";

// Asks the AI for a new version of one section, then shows old and new side by side.
// Nothing changes until the reviewer clicks "Use new version".
export function RegenerateDialog({
  formId,
  section,
  onClose,
  saveFirst,
}: {
  formId: string;
  section: FormSection | null;
  onClose: () => void;
  // The API regenerates from the saved form, so unsaved edits are saved first.
  saveFirst: () => Promise<void>;
}) {
  const update = useEditor((s) => s.update);
  const [instruction, setInstruction] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [proposal, setProposal] = useState<FormSection | null>(null);

  function close() {
    setInstruction("");
    setError(null);
    setProposal(null);
    setBusy(false);
    onClose();
  }

  async function run() {
    if (!section) return;
    setBusy(true);
    setError(null);
    try {
      await saveFirst();
      setProposal(await api.regenerateSection(formId, section.id, instruction));
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  function keep() {
    if (!section || !proposal) return;
    update((d) => {
      const i = d.sections.findIndex((s) => s.id === section.id);
      if (i >= 0) d.sections[i] = { ...proposal, id: section.id };
    });
    close();
  }

  return (
    <Dialog.Root open={!!section} onOpenChange={(o) => !o && close()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/40 data-[state=open]:animate-[fade-in_150ms_ease-out]" />
        <Dialog.Content className="fixed top-1/2 left-1/2 z-50 flex max-h-[90dvh] w-[min(52rem,calc(100vw-1.5rem))] -translate-x-1/2 -translate-y-1/2 flex-col rounded-[var(--radius-panel)] border border-rule bg-surface shadow-[var(--shadow-float)] data-[state=open]:animate-[fade-in_150ms_ease-out]">
          <div className="flex items-start justify-between gap-4 border-b border-rule px-5 py-4">
            <div className="min-w-0">
              <Dialog.Title className="text-[17px] font-medium">Regenerate “{section?.title}”</Dialog.Title>
              <Dialog.Description className="mt-0.5 text-[13px] text-ink-2">
                AI reads this section&apos;s part of the document again. You compare before anything changes.
              </Dialog.Description>
            </div>
            <Dialog.Close className="grid size-8 shrink-0 place-items-center rounded-[var(--radius-control)] text-ink-2 hover:bg-surface-2" aria-label="Close">
              <X className="size-4" />
            </Dialog.Close>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
            {!proposal ? (
              <div className="space-y-2">
                <label htmlFor="regen-instruction" className="text-[13px] font-medium">
                  What should change? <span className="font-normal text-ink-3">Optional</span>
                </label>
                <Textarea
                  id="regen-instruction"
                  value={instruction}
                  onChange={(e) => setInstruction(e.target.value)}
                  placeholder="For example: make the dosing questions numbers with units, and drop the background text"
                  rows={3}
                  disabled={busy}
                />
                {error && (
                  <p role="alert" className="flex items-start gap-2 rounded-[var(--radius-control)] bg-danger-tint p-3 text-[13px] text-danger">
                    <CircleAlert className="mt-0.5 size-4 shrink-0" />
                    {error}
                  </p>
                )}
              </div>
            ) : (
              <div className="grid gap-4 sm:grid-cols-2">
                <FieldList title="Current" section={section!} />
                <FieldList title="Suggested" section={proposal} highlight />
              </div>
            )}
          </div>

          <div className="flex flex-wrap justify-end gap-2 border-t border-rule px-5 py-3">
            {!proposal ? (
              <>
                <Button variant="secondary" onClick={close}>
                  Cancel
                </Button>
                <Button onClick={run} loading={busy}>
                  {!busy && <Sparkles />}
                  {busy ? "Regenerating..." : "Regenerate section"}
                </Button>
              </>
            ) : (
              <>
                <Button variant="secondary" onClick={close}>
                  Keep current
                </Button>
                <Button onClick={keep}>Use new version</Button>
              </>
            )}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function FieldList({ title, section, highlight }: { title: string; section: FormSection; highlight?: boolean }) {
  return (
    <div className={highlight ? "rounded-[var(--radius-control)] bg-band p-3" : "rounded-[var(--radius-control)] border border-rule p-3"}>
      <p className="text-[12px] text-ink-3">{title}</p>
      <p className="mt-0.5 font-medium">{section.title}</p>
      <ul className="mt-3 space-y-1.5 text-[13px]">
        {section.fields.map((f) => {
          const Icon = CONTROLS[f.type].icon;
          return (
            <li key={f.id} className="flex items-start gap-2">
              <Icon className="mt-0.5 size-3.5 shrink-0 text-ink-2" />
              <span className="min-w-0">
                {f.type === "static_text" ? <span className="text-ink-2 italic">{f.content}</span> : f.label}
                <span className="ml-1.5 text-[11px] text-ink-3">{CONTROLS[f.type].label}</span>
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
