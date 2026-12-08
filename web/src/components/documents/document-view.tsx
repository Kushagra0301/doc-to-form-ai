"use client";

import Link from "next/link";
import { use, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Check, CircleAlert, Download, FileQuestion, Loader2, Sparkles, SquarePen, Trash2 } from "lucide-react";
import { api } from "@/lib/api";
import { errorText, keys, useDeleteItem, useDocument, useFileLink } from "@/lib/queries";
import { useHydrated } from "@/lib/use-hydrated";
import { cn, formatBytes, formatDate } from "@/lib/utils";
import { WhyDisabled } from "@/components/ui/action";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/menu";
import { EmptyState, Skeleton } from "@/components/ui/misc";
import { PageHeader } from "@/components/page-header";
import { ScanButton } from "@/components/motion/scan-button";
import { Segmented } from "@/components/motion/segmented";
import { DocumentBlocks } from "./document-blocks";

const STEPS = [
  { label: "Reading the document", after: 0 },
  { label: "Finding sections and questions", after: 8 },
  { label: "Choosing a control for each field", after: 25 },
  { label: "Checking the form", after: 60 },
];

export function DocumentView({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  const qc = useQueryClient();
  const doc = useDocument(id);
  const original = useFileLink(id);
  const download = useFileLink(id, true);
  const del = useDeleteItem();
  const [confirm, setConfirm] = useState(false);
  const [tab, setTab] = useState<"text" | "original">("text");

  const analyse = useMutation({
    mutationFn: () => api.analyzeDocument(id),
    onSuccess: (form) => {
      qc.invalidateQueries({ queryKey: keys.documents });
      qc.invalidateQueries({ queryKey: keys.forms });
      router.push(`/forms/${form.id}/edit`);
    },
    onSettled: () => qc.invalidateQueries({ queryKey: [...keys.documents, id] }),
  });

  const hydrated = useHydrated();

  if (!hydrated || doc.isLoading) return <PageSkeleton />;
  if (doc.isError || !doc.data)
    return (
      <EmptyState
        icon={FileQuestion}
        title="Document not found"
        className="py-24"
        action={
          <Button asChild variant="secondary">
            <Link href="/documents">See all documents</Link>
          </Button>
        }
      >
        {errorText(doc.error)}
      </EmptyState>
    );

  const d = doc.data;
  const isPdf = d.contentType.includes("pdf");
  const counts = {
    headings: d.blocks.filter((b) => b.kind === "heading").length,
    tables: d.blocks.filter((b) => b.kind === "table").length,
  };

  return (
    <div>
      <PageHeader
        back={{ href: "/documents", label: "Documents" }}
        title={d.fileName}
        description={`${isPdf ? "PDF" : "Word document"} · ${formatBytes(d.sizeBytes)} · ${d.pageCount} page${d.pageCount === 1 ? "" : "s"} · uploaded ${formatDate(d.uploadedAt)}`}
        actions={
          <>
            <Button asChild variant="secondary">
              <a href={download.data} aria-disabled={!download.data}>
                <Download />
                Download
              </a>
            </Button>
            {d.isOwner && (
              <Button variant="danger-ghost" onClick={() => setConfirm(true)}>
                <Trash2 />
                Delete
              </Button>
            )}
          </>
        }
      />

      <div className="grid gap-6 px-4 py-6 sm:px-6 lg:grid-cols-[minmax(0,1fr)_340px] lg:px-9 lg:py-8">
        {/* The document */}
        <section aria-label="Document" className="min-w-0">
          {isPdf && (
            <Segmented
              label="How to show the document"
              className="mb-3"
              value={tab}
              onChange={setTab}
              options={[
                { value: "text", label: "Text as read" },
                { value: "original", label: "Original PDF" },
              ]}
            />
          )}
          {tab === "original" && isPdf ? (
            <iframe
              src={original.data}
              title={d.fileName}
              className="h-[75vh] w-full rounded-[var(--radius-panel)] border border-rule bg-surface"
            />
          ) : (
            <div className="rounded-[var(--radius-panel)] border border-rule bg-surface px-5 py-6 sm:px-12 sm:py-10">
              {d.blocks.length ? (
                <DocumentBlocks blocks={d.blocks} showIds />
              ) : (
                <EmptyState icon={FileQuestion} title="No text found">
                  This file has no readable text. If it is a scanned PDF, upload the Word version or a text PDF.
                </EmptyState>
              )}
            </div>
          )}
        </section>

        {/* Summary and the main action */}
        <aside className="order-first space-y-4 lg:order-none lg:sticky lg:top-6 lg:self-start">
          <div className="rounded-[var(--radius-panel)] bg-band p-5">
            <h2 className="text-[16px] font-medium">What was found</h2>
            <dl className="mt-4 grid grid-cols-3 gap-3 text-center">
              {[
                ["Blocks", d.blocks.length],
                ["Headings", counts.headings],
                ["Tables", counts.tables],
              ].map(([k, v]) => (
                <div key={k}>
                  <dd className="tabular text-[24px] leading-none font-medium tracking-[-0.03em]">{v}</dd>
                  <dt className="mt-1.5 text-[12px] text-ink-2">{k}</dt>
                </div>
              ))}
            </dl>
            <p className="mt-4 text-[13px] text-ink-2">
              Check that headings and tables look right on the left. The AI only sees what is shown there.
            </p>
          </div>

          <AnalysePanel
            running={analyse.isPending}
            error={analyse.isError ? errorText(analyse.error) : d.status === "Failed" ? (d.error ?? null) : null}
            latestFormId={d.latestFormId}
            disabled={!d.blocks.length}
            onStart={() => analyse.mutate()}
          />
        </aside>
      </div>

      <ConfirmDialog
        open={confirm}
        onOpenChange={setConfirm}
        title="Delete this document?"
        description={`"${d.fileName}" will be removed. Forms made from it are kept but lose the link to the original. This can't be undone.`}
        confirmLabel="Delete document"
        onConfirm={() =>
          del.mutate({ kind: "document", id: d.id, name: d.fileName }, { onSuccess: () => router.push("/documents") })
        }
      />
    </div>
  );
}

function AnalysePanel({
  running,
  error,
  latestFormId,
  disabled,
  onStart,
}: {
  running: boolean;
  error: string | null;
  latestFormId?: string | null;
  disabled: boolean;
  onStart: () => void;
}) {
  const [seconds, setSeconds] = useState(0);

  // Counts seconds while the analysis runs, to move through the steps.
  useEffect(() => {
    if (!running) return;
    const started = Date.now();
    const t = setInterval(() => setSeconds(Math.floor((Date.now() - started) / 1000)), 500);
    return () => {
      clearInterval(t);
      setSeconds(0);
    };
  }, [running]);

  if (running) {
    const current = STEPS.findLastIndex((s) => seconds >= s.after);
    return (
      <div className="rounded-[var(--radius-panel)] border border-rule p-5">
        <ScanButton icon={<Sparkles />} active disabled={false} className="mb-4 w-full" label="Analysing with AI">
          Scanning document
        </ScanButton>
        <h2 className="text-[16px] font-medium">Analysing with AI</h2>
        <p className="mt-1 text-[13px] text-ink-2">This takes up to 2 minutes for a long document. You can stay on this page.</p>
        <ol className="mt-4 space-y-3">
          {STEPS.map((s, i) => (
            <li key={s.label} className={cn("flex items-center gap-3 text-[14px]", i > current && "text-ink-3")}>
              <span className="grid size-5 place-items-center">
                {i < current ? <Check className="size-4" /> : i === current ? <Loader2 className="size-4 animate-spin" /> : <span className="size-1.5 rounded-full bg-rule-strong" />}
              </span>
              {s.label}
            </li>
          ))}
        </ol>
        {/* The server doesn't report progress, so this bar measures time against a typical run
            (about 90 s) and stops short of the end until the form arrives. */}
        <div className="mt-4 h-1 overflow-hidden rounded-full bg-surface-2" aria-hidden>
          <div className="h-full rounded-full bg-primary transition-[width] duration-500 ease-linear" style={{ width: `${Math.min(92, (seconds / 90) * 100)}%` }} />
        </div>
        <p className="tabular mt-2 text-[12px] text-ink-3">
          {seconds} s{seconds > 120 ? " · Longer than usual. Very large documents take a few minutes." : ""}
        </p>
        <p role="status" className="sr-only">
          {STEPS[current]?.label}
        </p>
      </div>
    );
  }

  return (
    <div className="rounded-[var(--radius-panel)] border border-rule p-5">
      <h2 className="text-[16px] font-medium">{latestFormId ? "A form exists" : "Make a form"}</h2>
      <p className="mt-1 text-[13px] text-ink-2">
        {latestFormId
          ? "Open the form made from this document, or analyse it again to get a fresh draft."
          : "AI reads the document and suggests a form. You review every field before anything is published."}
      </p>

      {error && (
        <div role="alert" className="mt-4 flex gap-2 rounded-[var(--radius-control)] bg-danger-tint p-3 text-[13px] text-danger">
          <CircleAlert className="mt-0.5 size-4 shrink-0" />
          <span>
            <span className="font-medium">Analysis failed.</span> {error}
          </span>
        </div>
      )}

      <div className="mt-4 flex flex-col gap-2">
        {latestFormId && (
          <Button asChild size="lg">
            <Link href={`/forms/${latestFormId}/edit`}>
              <SquarePen />
              Open form
            </Link>
          </Button>
        )}
        <WhyDisabled reason={disabled ? "No text was found in this document, so there's nothing to analyse." : null} className="w-full">
          {latestFormId ? (
            <Button size="lg" variant="secondary" onClick={onStart} disabled={disabled} className="w-full">
              <Sparkles />
              Analyse again
            </Button>
          ) : (
            <ScanButton icon={<Sparkles />} onClick={onStart} disabled={disabled} className="w-full">
              {error ? "Try analysis again" : "Analyse with AI"}
            </ScanButton>
          )}
        </WhyDisabled>
      </div>
    </div>
  );
}

function PageSkeleton() {
  return (
    <div>
      <div className="bg-band px-4 pt-8 pb-7 sm:px-6 lg:px-9">
        <Skeleton className="h-4 w-24" />
        <Skeleton className="mt-5 h-8 w-80 max-w-full" />
        <Skeleton className="mt-3 h-4 w-64 max-w-full" />
      </div>
      <div className="grid gap-6 px-4 py-6 sm:px-6 lg:grid-cols-[1fr_340px] lg:px-9 lg:py-8">
        <Skeleton className="h-[60vh] rounded-[var(--radius-panel)]" />
        <Skeleton className="h-64 rounded-[var(--radius-panel)]" />
      </div>
    </div>
  );
}
