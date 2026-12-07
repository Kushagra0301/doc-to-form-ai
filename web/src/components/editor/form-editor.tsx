"use client";

import Link from "next/link";
import { use, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Dialog } from "radix-ui";
import { toast } from "sonner";
import { ArrowLeft, Check, CircleAlert, Eye, FileQuestion, Loader2, Redo2, Send, Undo2, X } from "lucide-react";
import { api, ApiError } from "@/lib/api";
import { errorText, keys, useForm } from "@/lib/queries";
import { useHydrated } from "@/lib/use-hydrated";
import { selectionFromPath, useEditor } from "@/lib/editor-store";
import type { FormDefinition, FormSection, ValidationIssue } from "@/lib/form-schema";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Badge, EmptyState, Skeleton, Tooltip } from "@/components/ui/misc";
import { Menu, MenuContent, MenuItem, MenuLabel, MenuTrigger } from "@/components/ui/menu";
import { DocumentBlocks } from "@/components/documents/document-blocks";
import { Outline } from "./outline";
import { SettingsPanel } from "./field-settings";
import { RegenerateDialog } from "./regenerate-dialog";
import { Segmented } from "@/components/motion/segmented";

type SaveState = "saved" | "dirty" | "saving" | "error";

// True on screens wide enough for all three panels side by side.
function useWide() {
  const [wide, setWide] = useState(false);
  useEffect(() => {
    const mq = matchMedia("(min-width: 1280px)");
    const on = () => setWide(mq.matches);
    on();
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  return wide;
}

export function FormEditor({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const hydrated = useHydrated();
  const form = useForm(id);
  const load = useEditor((s) => s.load);
  const ready = useEditor((s) => s.formId === id && !!s.definition);

  // Load the saved form into the editor once per form (later refetches don't overwrite edits).
  useEffect(() => {
    if (form.data && useEditor.getState().formId !== id) load(id, form.data.definition);
  }, [form.data, id, load]);

  if (!hydrated || form.isLoading || (form.data && !ready)) return <EditorSkeleton />;
  if (form.isError || !form.data)
    return (
      <EmptyState
        icon={FileQuestion}
        title="Form not found"
        className="py-24"
        action={
          <Button asChild variant="secondary">
            <Link href="/forms">See all forms</Link>
          </Button>
        }
      >
        {errorText(form.error)}
      </EmptyState>
    );

  return <Editor formId={id} status={form.data.status} version={form.data.version} documentId={form.data.documentId ?? null} initialIssues={form.data.issues} />;
}

function Editor({
  formId,
  status: initialStatus,
  version: initialVersion,
  documentId,
  initialIssues,
}: {
  formId: string;
  status: "Draft" | "Published";
  version: number;
  documentId: string | null;
  initialIssues: ValidationIssue[];
}) {
  const router = useRouter();
  const qc = useQueryClient();
  const wide = useWide();
  const def = useEditor((s) => s.definition)!;
  const revision = useEditor((s) => s.revision);
  const selection = useEditor((s) => s.selection);
  const { update, select, undo, redo } = useEditor.getState();
  const canUndo = useEditor((s) => s.past.length > 0);
  const canRedo = useEditor((s) => s.future.length > 0);

  const [status, setStatus] = useState(initialStatus);
  const [version, setVersion] = useState(initialVersion);
  const [save, setSave] = useState<SaveState>("saved");
  const [issues, setIssues] = useState<ValidationIssue[]>(initialIssues);
  const [publishing, setPublishing] = useState(false);
  const [regen, setRegen] = useState<FormSection | null>(null);
  const [tab, setTab] = useState<"document" | "form">("form");
  const [sheet, setSheet] = useState(false);
  const [flash, setFlash] = useState<string | null>(null);
  const savedRevision = useRef(0);

  const doc = useQuery({
    queryKey: [...keys.documents, documentId],
    queryFn: () => api.getDocument(documentId!),
    enabled: !!documentId,
  });

  // ---- saving ----
  // Drafts save themselves a second after the last change. A published form is never changed
  // silently: the reviewer saves it on purpose, which creates the next version as a draft.
  const saveNow = useCallback(async () => {
    const { definition, revision: rev } = useEditor.getState();
    if (!definition || rev === savedRevision.current) return;
    setSave("saving");
    try {
      const saved = await api.saveForm(formId, definition);
      savedRevision.current = rev;
      setIssues(saved.issues);
      setStatus(saved.status);
      setVersion(saved.version);
      setSave(useEditor.getState().revision === rev ? "saved" : "dirty");
      qc.invalidateQueries({ queryKey: keys.forms });
    } catch (e) {
      setSave("error");
      throw e;
    }
  }, [formId, qc]);

  useEffect(() => {
    if (revision === savedRevision.current) return;
    setSave("dirty");
    if (status === "Published") return;
    const t = setTimeout(() => saveNow().catch(() => {}), 1000);
    return () => clearTimeout(t);
  }, [revision, status, saveNow]);

  // Check the form for problems while editing (the API is the single source of the rules).
  useEffect(() => {
    if (revision === 0) return;
    const t = setTimeout(() => {
      api.validateForm(def).then(setIssues).catch(() => {});
    }, 500);
    return () => clearTimeout(t);
  }, [revision, def]);

  // Warn before leaving with unsaved changes.
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      if (save === "dirty" || save === "saving" || save === "error") e.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [save]);

  // Ctrl+Z / Ctrl+Shift+Z / Ctrl+Y, except while typing (inputs have their own undo).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.closest("input, textarea, select, [contenteditable]")) return;
      if (!(e.ctrlKey || e.metaKey)) return;
      const k = e.key.toLowerCase();
      if (k === "z" && !e.shiftKey) {
        e.preventDefault();
        undo();
      } else if ((k === "z" && e.shiftKey) || k === "y") {
        e.preventDefault();
        redo();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [undo, redo]);

  // ---- the highlighter thread ----
  const highlighted = useMemo(() => {
    const set = new Set<string>();
    if (flash) set.add(flash);
    else if (selection?.kind === "field") {
      const f = def.sections.flatMap((s) => s.fields).find((x) => x.id === selection.fieldId);
      if (f?.sourceRef) set.add(f.sourceRef);
    } else if (selection?.kind === "section") {
      def.sections.find((s) => s.id === selection.sectionId)?.sourceRefs?.forEach((r) => set.add(r));
    }
    return set;
  }, [selection, def, flash]);

  const linkedCount = useMemo(() => {
    const m = new Map<string, number>();
    for (const f of def.sections.flatMap((s) => s.fields)) if (f.sourceRef) m.set(f.sourceRef, (m.get(f.sourceRef) ?? 0) + 1);
    return m;
  }, [def]);

  const docPanel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const first = [...highlighted][0];
    if (!first || !docPanel.current) return;
    const el = docPanel.current.querySelector(`[data-block-id="${first}"]`);
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    el?.scrollIntoView({ block: "center", behavior: reduce ? "auto" : "smooth" });
  }, [highlighted, tab]);

  // Clicking a block in the document selects the first field made from it.
  function onBlockClick(ref: string) {
    for (const s of def.sections) {
      const f = s.fields.find((x) => x.sourceRef === ref);
      if (f) {
        selectAndReveal({ kind: "field", sectionId: s.id, fieldId: f.id });
        return;
      }
    }
  }

  function selectAndReveal(sel: ReturnType<typeof selectionFromPath>) {
    setFlash(null);
    select(sel);
    if (!sel) return;
    if (!wide) setSheet(true);
    requestAnimationFrame(() => {
      const row = document.querySelector(sel.kind === "field" ? `[data-field-row="${sel.fieldId}"]` : `[aria-label="${CSS.escape(def.sections.find((s) => s.id === sel.sectionId)?.title ?? "")}"]`);
      row?.scrollIntoView({ block: "nearest" });
    });
  }

  function showSource(ref: string) {
    setFlash(ref);
    if (!wide) {
      setSheet(false);
      setTab("document");
    }
  }

  // On small screens, picking a field opens its settings in a sheet.
  const prevSel = useRef(selection);
  useEffect(() => {
    if (!wide && selection && selection !== prevSel.current) setSheet(true);
    prevSel.current = selection;
  }, [selection, wide]);

  // ---- publish ----
  async function publish() {
    setPublishing(true);
    try {
      await saveNow();
      await api.publishForm(formId);
      qc.invalidateQueries({ queryKey: keys.forms });
      toast.success("Form published", { description: "People can now fill it in." });
      router.push(`/forms/${formId}`);
    } catch (e) {
      if (e instanceof ApiError && e.status === 422) {
        toast.error("Fix the problems first", { description: "The list of problems is next to the Publish button." });
        api.validateForm(useEditor.getState().definition!).then(setIssues);
      } else toast.error("Couldn't publish", { description: errorText(e) });
    } finally {
      setPublishing(false);
    }
  }

  const blocks = doc.data?.blocks ?? [];

  return (
    <div className="flex min-h-[calc(100dvh-3.5rem)] flex-col lg:h-dvh lg:min-h-0">
      {/* Top bar */}
      <div className="sticky top-14 z-20 border-b border-rule bg-band lg:top-0">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3 sm:px-6">
          <Tooltip content="All forms">
            <Link href="/forms" className="grid size-9 shrink-0 place-items-center rounded-[var(--radius-control)] hover:bg-ink/5" aria-label="Back to all forms">
              <ArrowLeft className="size-4" />
            </Link>
          </Tooltip>
          <div className="min-w-0 flex-1 basis-48">
            <label htmlFor="form-title" className="sr-only">
              Form title
            </label>
            <input
              id="form-title"
              value={def.title}
              onChange={(e) => update((d: FormDefinition) => void (d.title = e.target.value))}
              className="w-full truncate rounded-md border border-transparent bg-transparent px-1.5 py-0.5 text-[18px] font-medium tracking-[-0.02em] hover:border-rule focus:border-ink focus:outline-none sm:text-[20px]"
            />
            <div className="flex items-center gap-2 px-1.5 text-[12px] text-ink-2">
              <Badge tone={status === "Published" ? "success" : "neutral"} className="py-0">
                {status} · v{version}
              </Badge>
              <SaveLabel state={save} published={status === "Published"} />
            </div>
          </div>

          <div className="flex items-center gap-1">
            <Tooltip content="Undo (Ctrl+Z)">
              <Button variant="ghost" size="icon" className="size-9" onClick={undo} disabled={!canUndo} aria-label="Undo">
                <Undo2 />
              </Button>
            </Tooltip>
            <Tooltip content="Redo (Ctrl+Shift+Z)">
              <Button variant="ghost" size="icon" className="size-9" onClick={redo} disabled={!canRedo} aria-label="Redo">
                <Redo2 />
              </Button>
            </Tooltip>

            <IssuesMenu issues={issues} onPick={(p) => selectAndReveal(selectionFromPath(def, p))} />

            {status === "Published" && save !== "saved" && (
              <Button variant="secondary" onClick={() => saveNow().catch((e) => toast.error("Couldn't save", { description: errorText(e) }))}>
                Save as v{version + 1}
              </Button>
            )}
            <Button asChild variant="secondary" className="hidden sm:inline-flex">
              <Link href={`/forms/${formId}`} onClick={() => saveNow().catch(() => {})}>
                <Eye />
                Preview
              </Link>
            </Button>
            <Tooltip content={issues.length ? `Fix ${issues.length} problem${issues.length === 1 ? "" : "s"} first` : status === "Published" && save === "saved" ? "Already published" : "Make the form available to fill in"}>
              <span>
                <Button onClick={publish} loading={publishing} disabled={issues.length > 0 || (status === "Published" && save === "saved")}>
                  {!publishing && <Send />}
                  Publish
                </Button>
              </span>
            </Tooltip>
          </div>
        </div>

        {/* Panel switcher on small screens */}
        {!wide && (
          <div className="px-4 pb-3 sm:px-6">
            <Segmented
              label="Panel"
              stretch
              className="sm:w-auto sm:min-w-80"
              value={tab}
              onChange={setTab}
              options={[
                { value: "document", label: "Original document" },
                { value: "form", label: "Form" },
              ]}
            />
          </div>
        )}
      </div>

      {/* Panels */}
      <div className={cn("min-h-0 flex-1", wide && "grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_360px]")}>
        {(wide || tab === "document") && (
          <section aria-label="Original document" className="min-h-0 overflow-y-auto border-rule bg-surface-2/50 xl:border-r">
            <div ref={docPanel} className="mx-auto max-w-3xl px-4 py-6 sm:px-6">
              <div className="rounded-[var(--radius-panel)] border border-rule bg-surface px-5 py-6 sm:pr-8 sm:pl-12">
                {!documentId ? (
                  <EmptyState icon={FileQuestion} title="No source document">
                    This form was made by hand or its document was deleted.
                  </EmptyState>
                ) : doc.isLoading ? (
                  <div className="space-y-3">
                    {Array.from({ length: 8 }, (_, i) => (
                      <Skeleton key={i} className="h-4" style={{ width: `${60 + ((i * 17) % 40)}%` }} />
                    ))}
                  </div>
                ) : (
                  <DocumentBlocks blocks={blocks} highlighted={highlighted} linkedCount={linkedCount} onBlockClick={onBlockClick} />
                )}
              </div>
              {documentId && (
                <p className="mt-3 text-center text-[12px] text-ink-3">Select a field to see where it came from. Click a marked block to jump to its field.</p>
              )}
            </div>
          </section>
        )}

        {(wide || tab === "form") && (
          <section aria-label="Form structure" className="min-h-0 overflow-y-auto xl:border-r xl:border-rule">
            <div className="mx-auto max-w-3xl px-4 py-6 sm:px-6">
              <Outline issues={issues} onRegenerate={setRegen} />
            </div>
          </section>
        )}

        {wide && (
          <aside aria-label="Settings" className="min-h-0 overflow-y-auto">
            <SettingsPanel issues={issues} onShowSource={showSource} />
          </aside>
        )}
      </div>

      {/* Settings sheet on small screens */}
      {!wide && (
        <Dialog.Root open={sheet && !!selection} onOpenChange={setSheet}>
          <Dialog.Portal>
            <Dialog.Overlay className="fixed inset-0 z-40 bg-black/30 data-[state=open]:animate-[fade-in_150ms_ease-out]" />
            <Dialog.Content className="fixed inset-x-0 bottom-0 z-50 max-h-[85dvh] overflow-y-auto rounded-t-[16px] border-t border-rule bg-surface pb-6 shadow-[var(--shadow-float)] sm:inset-x-auto sm:top-0 sm:right-0 sm:bottom-0 sm:max-h-none sm:w-[400px] sm:rounded-none sm:border-t-0 sm:border-l">
              <div className="sticky top-0 z-10 flex items-center justify-between border-b border-rule bg-surface px-5 py-3">
                <Dialog.Title className="text-[15px] font-medium">Settings</Dialog.Title>
                <Dialog.Close className="grid size-9 place-items-center rounded-[var(--radius-control)] hover:bg-surface-2" aria-label="Close settings">
                  <X className="size-4" />
                </Dialog.Close>
              </div>
              <Dialog.Description className="sr-only">Change the selected field or section.</Dialog.Description>
              <SettingsPanel issues={issues} onShowSource={showSource} />
            </Dialog.Content>
          </Dialog.Portal>
        </Dialog.Root>
      )}

      <RegenerateDialog formId={formId} section={regen} onClose={() => setRegen(null)} saveFirst={saveNow} />
    </div>
  );
}

function SaveLabel({ state, published }: { state: SaveState; published: boolean }) {
  if (state === "saving")
    return (
      <span className="flex items-center gap-1" aria-live="polite">
        <Loader2 className="size-3 animate-spin" /> Saving
      </span>
    );
  if (state === "error")
    return (
      <span className="flex items-center gap-1 text-danger" role="alert">
        <CircleAlert className="size-3" /> Not saved
      </span>
    );
  if (state === "dirty") return <span>{published ? "Unsaved changes" : "Changes pending"}</span>;
  return (
    <span className="flex items-center gap-1" aria-live="polite">
      <Check className="size-3" /> Saved
    </span>
  );
}

function IssuesMenu({ issues, onPick }: { issues: ValidationIssue[]; onPick: (path: string) => void }) {
  if (issues.length === 0)
    return (
      <span className="hidden h-9 items-center gap-1.5 px-2 text-[13px] text-success md:flex">
        <Check className="size-4" />
        No problems
      </span>
    );
  return (
    <Menu>
      <MenuTrigger asChild>
        <Button variant="ghost" className="text-danger hover:bg-danger-tint">
          <CircleAlert />
          {issues.length}
          <span className="hidden md:inline">problem{issues.length === 1 ? "" : "s"}</span>
        </Button>
      </MenuTrigger>
      <MenuContent className="max-h-[60vh] w-80 overflow-y-auto">
        <MenuLabel>Click a problem to go to it</MenuLabel>
        {issues.map((i) => (
          <MenuItem key={i.path + i.message} onSelect={() => onPick(i.path)} className="h-auto py-2 leading-snug">
            <CircleAlert className="mt-0.5 self-start text-danger" />
            {i.message}
          </MenuItem>
        ))}
      </MenuContent>
    </Menu>
  );
}

function EditorSkeleton() {
  return (
    <div>
      <div className="bg-band px-6 py-4">
        <Skeleton className="h-7 w-80 max-w-full" />
        <Skeleton className="mt-2 h-4 w-40" />
      </div>
      <div className="grid gap-6 p-6 xl:grid-cols-[1fr_1fr_360px]">
        <Skeleton className="h-[60vh] rounded-[var(--radius-panel)]" />
        <div className="space-y-3">
          {Array.from({ length: 4 }, (_, i) => (
            <Skeleton key={i} className="h-32 rounded-[var(--radius-panel)]" />
          ))}
        </div>
        <Skeleton className="hidden h-[60vh] rounded-[var(--radius-panel)] xl:block" />
      </div>
    </div>
  );
}
