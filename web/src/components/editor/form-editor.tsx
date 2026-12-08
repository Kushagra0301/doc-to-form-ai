"use client";

import Link from "next/link";
import { GoToMenu } from "@/components/go-to-menu";
import { use, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertDialog } from "radix-ui";
import { toast } from "sonner";
import { ArrowLeft, Check, CircleAlert, Copy, CopyPlus, Download, ExternalLink, Eye, FileQuestion, FileText, Inbox, ListChecks, Loader2, MoreHorizontal, Redo2, Send, Undo2 } from "lucide-react";
import { downloadFormJson, duplicateForm } from "@/lib/form-json";
import { ActionButton, useCopied, WhyDisabled } from "@/components/ui/action";
import { api, ApiError } from "@/lib/api";
import { errorText, keys, useFileLink, useForm } from "@/lib/queries";
import { ShareButton } from "@/components/editor/share-dialog";
import { useHydrated } from "@/lib/use-hydrated";
import { selectionFromPath, useEditor } from "@/lib/editor-store";
import { useReview } from "@/lib/review";
import { isPrefilled } from "@/lib/prefill";
import type { FormDefinition, FormField, FormSection, ValidationIssue } from "@/lib/form-schema";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Badge, EmptyState, Skeleton, Tooltip } from "@/components/ui/misc";
import { ConfirmDialog, Menu, MenuContent, MenuItem, MenuLabel, MenuSeparator, MenuTrigger } from "@/components/ui/menu";
import { DocumentBlocks } from "@/components/documents/document-blocks";
import { Outline } from "./outline";
import { RegenerateDialog } from "./regenerate-dialog";
import { Segmented } from "@/components/motion/segmented";

type SaveState = "saved" | "dirty" | "saving" | "error";

// True on screens wide enough for the document and the form side by side.
function useWide() {
  const [wide, setWide] = useState(false);
  useEffect(() => {
    const mq = matchMedia("(min-width: 1024px)");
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
    if (form.data && useReview.getState().formId !== id) useReview.getState().load(id, !!form.data.documentId);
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
  // Viewers may look but not change anything, so they get the form as people see it, not the editor.
  if (form.data.role === "viewer" || form.data.role === "filler")
    return (
      <EmptyState
        icon={Eye}
        title="You can view this form but not edit it"
        className="py-24"
        action={
          <Button asChild variant="secondary">
            <Link href={`/forms/${id}`}>Open the form</Link>
          </Button>
        }
      >
        {form.data.ownerEmail ? `Ask ${form.data.ownerEmail} to make you an editor.` : "Ask the form's owner to make you an editor."}
      </EmptyState>
    );

  return <Editor formId={id} status={form.data.status} version={form.data.version} documentId={form.data.documentId ?? null} initialIssues={form.data.issues} isOwner={form.data.role === "owner"} />;
}

function Editor({
  formId,
  status: initialStatus,
  version: initialVersion,
  documentId,
  initialIssues,
  isOwner,
}: {
  formId: string;
  status: "Draft" | "Published";
  version: number;
  documentId: string | null;
  initialIssues: ValidationIssue[];
  isOwner: boolean;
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
  const [confirmPublish, setConfirmPublish] = useState(false);
  const reviewOn = useReview((r) => r.enabled);
  const checked = useReview((r) => r.checked);
  const unchecked = reviewOn ? def.sections.filter((s) => !checked.includes(s.id)) : [];
  // Questions that start with an answer already in them. Everyone who opens the published form sees it.
  const prefilled = prefilledFields(def);
  const [confirmPrefill, setConfirmPrefill] = useState(false);
  const [regen, setRegen] = useState<FormSection | null>(null);
  const [tab, setTab] = useState<"document" | "form">("form");
  const [flash, setFlash] = useState<string | null>(null);
  const savedRevision = useRef(0);

  const doc = useQuery({
    queryKey: [...keys.documents, documentId],
    queryFn: () => api.getDocument(documentId!),
    enabled: !!documentId,
  });
  const fileLink = useFileLink(documentId ?? undefined);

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
      // The owner may have made this person a viewer, or removed them, while the editor was open.
      // Ask for the form again: the page then shows what they may still do.
      if (e instanceof ApiError && (e.status === 403 || e.status === 404))
        qc.invalidateQueries({ queryKey: [...keys.forms, formId] });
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
    if (!wide) setTab("form");
    requestAnimationFrame(() => {
      const row = document.querySelector(sel.kind === "field" ? `[data-field-row="${sel.fieldId}"]` : `[data-section="${sel.sectionId}"]`);
      row?.scrollIntoView({ block: "nearest" });
    });
  }

  function showSource(ref: string) {
    setFlash(ref);
    if (!wide) setTab("document");
  }

  // ---- preview, copy, JSON ----
  // Preview opens in a new tab so the editor stays where it is. The tab is opened at once (a popup
  // opened after waiting would be blocked) and pointed at the form once the latest edits are saved.
  function openPreview(e?: React.MouseEvent) {
    e?.preventDefault();
    const url = `/forms/${formId}`;
    const tab = window.open("", "_blank");
    saveNow()
      .catch(() => {})
      .finally(() => {
        // If the browser blocked the new tab, open the preview here instead (edits are saved).
        if (tab) tab.location.href = url;
        else router.push(url);
      });
  }

  // The menu closes on click, so progress shows in a toast that turns into the result.
  const duplicating = useRef(false);
  async function duplicate() {
    if (duplicating.current) return;
    duplicating.current = true;
    const t = toast.loading("Duplicating form…");
    try {
      await saveNow();
      const copy = await duplicateForm(useEditor.getState().definition!, documentId);
      qc.invalidateQueries({ queryKey: keys.forms });
      toast.success("Form duplicated", { id: t, description: `Now editing “${copy.title}”.` });
      router.push(`/forms/${copy.id}/edit`);
    } catch (e) {
      toast.error("Couldn't duplicate the form", { id: t, description: errorText(e) });
    } finally {
      duplicating.current = false;
    }
  }

  // ---- publish ----
  // Saves and publishes; true when it worked. The button shows the tick, then publishDone() moves on.
  async function publishNow() {
    try {
      await saveNow();
      await api.publishForm(formId);
      qc.invalidateQueries({ queryKey: keys.forms });
      return true;
    } catch (e) {
      if (e instanceof ApiError && e.status === 422) {
        toast.error("Fix the problems first", { description: "The list of problems is next to the Publish button." });
        api.validateForm(useEditor.getState().definition!).then(setIssues);
      } else toast.error("Couldn't publish", { description: errorText(e) });
      return false;
    }
  }

  function publishDone() {
    toast.success("Form published", { description: "People can now fill it in." });
    router.push(`/forms/${formId}`);
  }

  // From a dialog: no button to show the tick, so go straight on.
  async function publish() {
    if (await publishNow()) publishDone();
  }

  function clearPrefilled() {
    update((d) => {
      for (const sec of d.sections) for (const f of sec.fields) if (isPrefilled(f)) f.defaultValue = null;
    });
  }

  const publishBlocked = issues.length
    ? `Fix ${issues.length} problem${issues.length === 1 ? "" : "s"} first`
    : status === "Published" && save === "saved"
      ? "Already published. Edit the form to make a new version."
      : null;

  const blocks = doc.data?.blocks ?? [];
  const questionCount = def.sections.reduce((n, s) => n + s.fields.filter((f) => f.type !== "static_text").length, 0);

  return (
    // data-focus-mode hides the app sidebar and top bar (see globals.css), so the editor gets the whole screen.
    <div data-focus-mode className="flex min-h-dvh flex-col lg:h-dvh lg:min-h-0">
      <ConfirmDialog
        open={confirmPublish}
        onOpenChange={setConfirmPublish}
        tone="primary"
        title={`Publish with ${unchecked.length} section${unchecked.length === 1 ? "" : "s"} not checked?`}
        description={
          <>
            The AI can misread a document, so each section is worth comparing with the original. Not marked as checked yet:{" "}
            {unchecked.map((s) => s.title || "Untitled section").join(", ")}.
          </>
        }
        confirmLabel="Publish anyway"
        onConfirm={() => (prefilled.length > 0 ? setConfirmPrefill(true) : void publish())}
      />
      <PrefillDialog
        open={confirmPrefill}
        onOpenChange={setConfirmPrefill}
        fields={prefilled}
        onClearAndPublish={() => {
          clearPrefilled();
          void publish();
        }}
        onPublish={() => void publish()}
      />
      {/* Top bar */}
      <div className="sticky top-0 z-20 border-b border-rule bg-surface">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3 sm:px-6">
          {/* The sidebar is hidden here, so this menu is the way to every other page. */}
          <div className="flex items-center gap-0.5">
            <GoToMenu onNavigate={() => void saveNow().catch(() => {})} />
            <Tooltip content="All forms">
              <Link href="/forms" className="grid size-9 shrink-0 place-items-center rounded-[var(--radius-control)] hover:bg-ink/5" aria-label="Back to all forms">
                <ArrowLeft className="size-4" />
              </Link>
            </Tooltip>
          </div>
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
              {reviewOn && def.sections.length > 0 && (
                <span className="tabular hidden sm:inline">
                  · {def.sections.length - unchecked.length} of {def.sections.length} sections checked
                </span>
              )}
            </div>
          </div>

          <div className="flex items-center gap-1">
            {canUndo ? (
              <Tooltip content="Undo (Ctrl+Z)">
                <Button variant="ghost" size="icon" className="size-9" onClick={undo} aria-label="Undo">
                  <Undo2 />
                </Button>
              </Tooltip>
            ) : (
              <WhyDisabled reason="Nothing to undo yet">
                <Button variant="ghost" size="icon" className="size-9" disabled aria-label="Undo" tabIndex={-1}>
                  <Undo2 />
                </Button>
              </WhyDisabled>
            )}
            {canRedo ? (
              <Tooltip content="Redo (Ctrl+Shift+Z)">
                <Button variant="ghost" size="icon" className="size-9" onClick={redo} aria-label="Redo">
                  <Redo2 />
                </Button>
              </Tooltip>
            ) : (
              <WhyDisabled reason="Nothing to redo">
                <Button variant="ghost" size="icon" className="size-9" disabled aria-label="Redo" tabIndex={-1}>
                  <Redo2 />
                </Button>
              </WhyDisabled>
            )}

            <IssuesMenu issues={issues} onPick={(p) => selectAndReveal(selectionFromPath(def, p))} />

            {status === "Published" && save !== "saved" && (
              <ActionButton
                variant="secondary"
                doneLabel="Saved"
                busyLabel="Saving"
                onAction={() =>
                  saveNow().then(
                    () => true,
                    (e) => {
                      toast.error("Couldn't save", { description: errorText(e) });
                      return false;
                    },
                  )
                }
              >
                Save as v{version + 1}
              </ActionButton>
            )}
            <Button asChild variant="secondary" className="hidden sm:inline-flex">
              <a href={`/forms/${formId}`} target="_blank" rel="noopener" onClick={openPreview}>
                <Eye />
                Preview
              </a>
            </Button>
            <Button asChild variant="secondary" className="hidden sm:inline-flex">
              <Link href={`/forms/${formId}/responses`}>
                <Inbox />
                Responses
              </Link>
            </Button>
            {isOwner && <ShareButton formId={formId} />}
            <MoreMenu onPreview={openPreview} onDuplicate={duplicate} onDownload={() => downloadFormJson(useEditor.getState().definition!)} />
            <WhyDisabled reason={publishBlocked}>
              <ActionButton
                disabled={!!publishBlocked}
                tabIndex={publishBlocked ? -1 : undefined}
                doneLabel="Published"
                busyLabel="Publishing"
                onAction={async () => {
                  if (unchecked.length > 0 && status !== "Published") {
                    setConfirmPublish(true);
                    return "cancel";
                  }
                  if (prefilled.length > 0) {
                    setConfirmPrefill(true);
                    return "cancel";
                  }
                  return publishNow();
                }}
                onDone={publishDone}
              >
                <Send />
                Publish
              </ActionButton>
            </WhyDisabled>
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
      <div className={cn("min-h-0 flex-1", wide && "grid grid-cols-[minmax(0,5fr)_minmax(0,7fr)]")}>
        {(wide || tab === "document") && (
          <section aria-label="Original document" className="min-h-0 overflow-y-auto border-rule bg-desk lg:border-r">
            <PaneHeader icon={FileText} label="Original document" className="bg-desk/95">
              {doc.data && (
                <>
                  <span className="truncate text-ink-2">{doc.data.fileName}</span>
                  <a
                    href={fileLink.data}
                    target="_blank"
                    rel="noopener"
                    className="ml-auto flex shrink-0 items-center gap-1 rounded-md px-1.5 py-0.5 text-ink-2 hover:bg-ink/5 hover:text-ink"
                  >
                    Open file
                    <ExternalLink className="size-3" />
                  </a>
                </>
              )}
            </PaneHeader>
            <div ref={docPanel} className="mx-auto max-w-3xl px-4 py-6 sm:px-6">
              <div className="rounded-[var(--radius-panel)] border border-rule-strong/60 bg-paper px-5 py-6 sm:pr-8 sm:pl-12">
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
          <section aria-label="Form" className="min-h-0 overflow-y-auto bg-ground">
            <PaneHeader icon={ListChecks} label="Form" className="bg-ground/95">
              <span className="tabular text-ink-2">
                {def.sections.length} section{def.sections.length === 1 ? "" : "s"} · {questionCount} question{questionCount === 1 ? "" : "s"}
              </span>
            </PaneHeader>
            <div className="mx-auto max-w-3xl px-4 py-6 sm:px-6">
              <Outline issues={issues} onRegenerate={setRegen} onShowSource={showSource} />
            </div>
          </section>
        )}

      </div>

      <RegenerateDialog formId={formId} section={regen} onClose={() => setRegen(null)} saveFirst={saveNow} />
    </div>
  );
}

// A thin label across the top of each panel so it's always clear which side is which.
function PaneHeader({ icon: Icon, label, className, children }: { icon: React.ElementType; label: string; className?: string; children?: React.ReactNode }) {
  return (
    <div className={cn("sticky top-0 z-10 flex h-10 items-center gap-2 border-b border-rule px-4 text-[12px] sm:px-6", className)}>
      <Icon className="size-3.5 shrink-0 text-ink-2" aria-hidden />
      <span className="shrink-0 font-medium text-ink">{label}</span>
      {children && <span className="text-ink-3" aria-hidden>·</span>}
      {children}
    </div>
  );
}

function MoreMenu({ onPreview, onDuplicate, onDownload }: { onPreview: () => void; onDuplicate: () => void; onDownload: () => void }) {
  const { copied, copy } = useCopied();
  return (
    <Menu>
      <Tooltip content="More">
        <MenuTrigger asChild>
          <Button variant="ghost" size="icon" className="size-9" aria-label="More actions">
            <MoreHorizontal />
          </Button>
        </MenuTrigger>
      </Tooltip>
      <MenuContent align="end" className="w-56">
        <MenuItem onSelect={onPreview} className="sm:hidden">
          <Eye />
          Preview in a new tab
        </MenuItem>
        <MenuItem onSelect={onDuplicate}>
          <CopyPlus />
          Duplicate form
        </MenuItem>
        <MenuSeparator />
        <MenuLabel>Form JSON</MenuLabel>
        <MenuItem onSelect={onDownload}>
          <Download />
          Download JSON
        </MenuItem>
        {/* Stays open for a moment so "Copied" can be seen where the click happened. */}
        <MenuItem
          onSelect={(e) => {
            e.preventDefault();
            copy(() => JSON.stringify(useEditor.getState().definition, null, 2));
          }}
        >
          {copied ? <Check className="animate-[pop_250ms_var(--ease-spring)]" /> : <Copy />}
          {copied ? "Copied" : "Copy JSON"}
        </MenuItem>
        <span role="status" className="sr-only">
          {copied ? "JSON copied" : ""}
        </span>
      </MenuContent>
    </Menu>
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
  if (issues.length === 0) return null;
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
    <div data-focus-mode>
      <div className="border-b border-rule px-6 py-4">
        <Skeleton className="h-7 w-80 max-w-full" />
        <Skeleton className="mt-2 h-4 w-40" />
      </div>
      <div className="grid gap-6 p-6 lg:grid-cols-[5fr_7fr]">
        <Skeleton className="h-[60vh] rounded-[var(--radius-panel)]" />
        <div className="space-y-3">
          {Array.from({ length: 4 }, (_, i) => (
            <Skeleton key={i} className="h-32 rounded-[var(--radius-panel)]" />
          ))}
        </div>
      </div>
    </div>
  );
}

function prefilledFields(def: FormDefinition) {
  return def.sections.flatMap((s) => s.fields.filter(isPrefilled));
}

// Before publishing a form whose questions start with answers in them. A form made from a filled-in
// copy of a document can carry one person's answers (names, dates, ticked boxes), and everyone who
// opens the link would see them.
function PrefillDialog({
  open,
  onOpenChange,
  fields,
  onClearAndPublish,
  onPublish,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  fields: FormField[];
  onClearAndPublish: () => void;
  onPublish: () => void;
}) {
  const n = fields.length;
  return (
    <AlertDialog.Root open={open} onOpenChange={onOpenChange}>
      <AlertDialog.Portal>
        <AlertDialog.Overlay className="fixed inset-0 z-50 bg-black/40 data-[state=open]:animate-[fade-in_150ms_ease-out]" />
        <AlertDialog.Content className="fixed top-1/2 left-1/2 z-50 max-h-[85vh] w-[min(30rem,calc(100vw-2rem))] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-[var(--radius-panel)] border border-rule bg-surface p-5 shadow-[var(--shadow-float)] data-[state=open]:animate-[fade-in_150ms_ease-out]">
          <AlertDialog.Title className="text-[16px] font-semibold">
            {n} question{n === 1 ? " starts" : "s start"} already answered
          </AlertDialog.Title>
          <AlertDialog.Description className="mt-1.5 text-[14px] text-ink-2">
            Everyone who opens the form will see these answers filled in. Keep them only if they are the same for everyone, like a protocol
            number. If the document was someone&apos;s filled-in copy, they are that person&apos;s answers.
          </AlertDialog.Description>
          <ul className="mt-3 max-h-48 divide-y divide-rule overflow-y-auto rounded-[var(--radius-control)] border border-rule text-[13px]">
            {fields.map((f) => (
              <li key={f.id} className="flex gap-3 px-3 py-2">
                <span className="min-w-0 flex-1 truncate">{f.label || "Untitled question"}</span>
                <span className="max-w-[45%] truncate text-ink-2" title={f.defaultValue ?? undefined}>
                  {f.defaultValue}
                </span>
              </li>
            ))}
          </ul>
          <div className="mt-5 flex flex-wrap justify-end gap-2">
            <AlertDialog.Cancel asChild>
              <Button variant="ghost">Cancel</Button>
            </AlertDialog.Cancel>
            <AlertDialog.Action asChild>
              <Button variant="secondary" onClick={onPublish}>
                Publish with them
              </Button>
            </AlertDialog.Action>
            <AlertDialog.Action asChild>
              <Button onClick={onClearAndPublish}>Clear them and publish</Button>
            </AlertDialog.Action>
          </div>
        </AlertDialog.Content>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  );
}
