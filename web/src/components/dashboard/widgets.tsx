"use client";

import Link from "next/link";
import { ArrowUpRight, FileText, Plus, Send, Sparkles, SquarePen } from "lucide-react";
import { motion, useReducedMotion } from "framer-motion";
import type { DocumentSummary, FormSummary } from "@/lib/form-schema";
import { cn, timeAgo } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { RollingNumber } from "@/components/motion/rolling-number";

// One card in the dashboard grid: title top left, a round arrow link top right.
export function Widget({
  title,
  href,
  linkLabel,
  className,
  bodyClassName,
  children,
}: {
  title: string;
  href?: string;
  linkLabel?: string;
  className?: string;
  bodyClassName?: string;
  children: React.ReactNode;
}) {
  return (
    <section
      aria-label={title}
      className={cn("flex min-w-0 flex-col rounded-[var(--radius-card)] border border-rule bg-surface p-5 sm:p-6", className)}
    >
      <header className="flex items-center justify-between gap-3">
        <h2 className="truncate text-[17px] font-medium tracking-[-0.015em]">{title}</h2>
        {href && (
          <Link
            href={href}
            aria-label={linkLabel ?? `Open ${title.toLowerCase()}`}
            className="grid size-8 shrink-0 place-items-center rounded-full border border-rule text-ink transition-colors hover:border-rule-strong hover:bg-surface-2"
          >
            <ArrowUpRight className="size-4" />
          </Link>
        )}
      </header>
      <div className={cn("mt-5 min-h-0 flex-1", bodyClassName)}>{children}</div>
    </section>
  );
}

// Big number card, the "Total portfolio value" of this app.
export function HeroWidget({ fields, forms, documents }: { fields: number; forms: number; documents: number }) {
  return (
    <section
      aria-label="Fields drafted by AI"
      className="relative isolate flex min-h-[220px] min-w-0 flex-col justify-between overflow-hidden rounded-[var(--radius-card)] border border-rule bg-surface p-5 sm:p-6"
    >
      <div className="relative z-10 max-w-[60%] max-sm:max-w-none">
        <h2 className="text-[17px] font-medium tracking-[-0.015em]">Fields drafted by AI</h2>
        <p className="mt-4 text-[56px] leading-none font-medium tracking-[-0.045em] sm:text-[72px]">
          <RollingNumber value={fields} />
        </p>
        <p className="mt-3 text-[13px] text-ink-2">
          Across {forms} {forms === 1 ? "form" : "forms"} made from {documents} {documents === 1 ? "document" : "documents"}.
        </p>
      </div>
      <div className="relative z-10 mt-6 flex flex-wrap gap-2">
        <Button asChild>
          <Link href="/documents/new">
            <Plus />
            Upload document
          </Link>
        </Button>
        <Button asChild variant="secondary">
          <Link href="/forms">See all forms</Link>
        </Button>
      </div>
      <HeroArt />
    </section>
  );
}

// A document page turning into a form: the sheet behind, the form card sliding in front.
function HeroArt() {
  const reduce = useReducedMotion();
  return (
    <div aria-hidden className="pointer-events-none absolute inset-y-0 right-0 hidden w-[42%] sm:block">
      <div className="absolute top-8 right-[34%] h-[180px] w-[150px] -rotate-6 rounded-[10px] border border-rule bg-surface-2 p-4 shadow-sm">
        <div className="h-2 w-3/4 rounded-full bg-ink/70" />
        {[100, 92, 96, 70, 88, 94, 60].map((w, i) => (
          <div key={i} className="mt-2.5 h-1.5 rounded-full bg-ink/15" style={{ width: `${w}%` }} />
        ))}
      </div>
      <motion.div
        initial={reduce ? false : { opacity: 0, x: 24, rotate: 10 }}
        animate={{ opacity: 1, x: 0, rotate: 5 }}
        transition={{ duration: 0.7, delay: 0.15, ease: [0.16, 1, 0.3, 1] }}
        className="absolute top-12 right-[8%] h-[190px] w-[160px] rounded-[10px] border border-rule-strong bg-surface p-4 shadow-lg"
      >
        <div className="h-2 w-1/2 rounded-full bg-ink/70" />
        <div className="mt-4 h-1.5 w-1/3 rounded-full bg-ink/30" />
        <div className="mt-1.5 h-6 rounded-[5px] border border-rule-strong" />
        <div className="mt-3 h-1.5 w-2/5 rounded-full bg-ink/30" />
        <div className="hatch mt-1.5 h-6 rounded-[5px]" />
        <div className="mt-3 flex items-center gap-1.5">
          <span className="size-3 rounded-[3px] bg-ink" />
          <span className="h-1.5 w-1/2 rounded-full bg-ink/30" />
        </div>
        <div className="mt-3 h-5 w-1/2 rounded-[5px] bg-ink" />
      </motion.div>
    </div>
  );
}

type Event = { id: string; title: string; what: string; at: string; href: string; kind: "doc" | "pdf" | "form" | "published" };

const dayLabel = (iso: string) => {
  const d = new Date(iso);
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);
  if (d.toDateString() === today.toDateString()) return "Today";
  if (d.toDateString() === yesterday.toDateString()) return "Yesterday";
  return new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric" }).format(d);
};

// Uploads, saves and publishes, newest first, grouped by day.
export function ActivityWidget({ docs, forms, className }: { docs: DocumentSummary[]; forms: FormSummary[]; className?: string }) {
  const events: Event[] = [
    ...docs.map<Event>((d) => ({
      id: `d-${d.id}`,
      title: d.fileName,
      what: d.status === "Failed" ? "Uploaded, analysis failed" : "Uploaded",
      at: d.uploadedAt,
      href: `/documents/${d.id}`,
      kind: d.contentType.includes("pdf") ? "pdf" : "doc",
    })),
    ...forms.map<Event>((f) =>
      f.status === "Published" && f.publishedAt
        ? { id: `f-${f.id}`, title: f.title, what: `Published, version ${f.version}`, at: f.publishedAt, href: `/forms/${f.id}`, kind: "published" }
        : { id: `f-${f.id}`, title: f.title, what: "Draft saved", at: f.updatedAt, href: `/forms/${f.id}/edit`, kind: "form" },
    ),
  ]
    .sort((a, b) => b.at.localeCompare(a.at))
    .slice(0, 8);

  const groups: { label: string; items: Event[] }[] = [];
  for (const e of events) {
    const label = dayLabel(e.at);
    const last = groups.at(-1);
    if (last?.label === label) last.items.push(e);
    else groups.push({ label, items: [e] });
  }

  return (
    <Widget title="Recent activity" href="/documents" linkLabel="Open all documents" className={className} bodyClassName="space-y-3">
      {groups.length === 0 ? (
        <p className="grid h-full min-h-32 place-items-center rounded-[var(--radius-panel)] border border-dashed border-rule text-[13px] text-ink-3">
          Nothing yet. Upload a document to start.
        </p>
      ) : (
        groups.map((g) => (
          <div key={g.label} className="rounded-[var(--radius-panel)] bg-surface-2 p-2">
            <h3 className="px-2 pt-1 pb-2 text-[11px] font-medium text-ink-2">{g.label}</h3>
            <ul className="space-y-1">
              {g.items.map((e) => (
                <li key={e.id}>
                  <Link href={e.href} className="flex items-center gap-3 rounded-[var(--radius-control)] bg-surface px-2.5 py-2 transition-colors hover:bg-ground">
                    <EventIcon kind={e.kind} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[13px] font-medium">{e.title}</span>
                      <span className="block truncate text-[11px] text-ink-2">{e.what}</span>
                    </span>
                    <span className="shrink-0 text-[11px] text-ink-2 tabular">{timeAgo(e.at)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ))
      )}
    </Widget>
  );
}

function EventIcon({ kind }: { kind: Event["kind"] }) {
  if (kind === "doc" || kind === "pdf")
    return (
      <span className="grid size-9 shrink-0 place-items-center rounded-[8px] border border-rule text-[9px] font-semibold tracking-wide">
        {kind === "pdf" ? "PDF" : "DOC"}
      </span>
    );
  return (
    <span
      className={cn(
        "grid size-9 shrink-0 place-items-center rounded-[8px]",
        kind === "published" ? "bg-invert text-invert-ink" : "hatch text-ink",
      )}
    >
      {kind === "published" ? <Send className="size-4" /> : <SquarePen className="size-4" />}
    </span>
  );
}

// Things waiting on the user: drafts to review, documents to analyse.
export function ReviewWidget({ docs, forms, className }: { docs: DocumentSummary[]; forms: FormSummary[]; className?: string }) {
  const drafts = forms.filter((f) => f.status === "Draft").sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  const toAnalyse = docs.filter((d) => d.status === "Uploaded" || (d.status === "Failed" && !d.latestFormId));
  const rows = [
    ...drafts.map((f) => ({
      id: f.id,
      title: f.title,
      sub: f.documentName ? `From ${f.documentName}` : "No source document",
      meta: `${f.fieldCount} fields · saved ${timeAgo(f.updatedAt)}`,
      href: `/forms/${f.id}/edit`,
      action: "Review",
      icon: SquarePen,
    })),
    ...toAnalyse.map((d) => ({
      id: d.id,
      title: d.fileName,
      sub: d.status === "Failed" ? "Analysis failed. Try again." : "Not analysed yet",
      meta: `${d.blockCount} blocks · uploaded ${timeAgo(d.uploadedAt)}`,
      href: `/documents/${d.id}`,
      action: "Analyse",
      icon: Sparkles,
    })),
  ].slice(0, 5);

  return (
    <Widget title="Waiting for you" href="/forms" linkLabel="Open all forms" className={className}>
      {rows.length === 0 ? (
        <p className="grid min-h-32 place-items-center rounded-[var(--radius-panel)] border border-dashed border-rule text-[13px] text-ink-3">
          Nothing to review. New drafts show up here.
        </p>
      ) : (
        <ul className="divide-y divide-rule">
          {rows.map((r, i) => (
            <li key={r.id} className="flex items-center gap-4 py-3 first:pt-0 last:pb-0">
              <span
                className={cn(
                  "grid size-10 shrink-0 place-items-center rounded-[10px]",
                  i === 0 ? "bg-invert text-invert-ink" : "border border-rule",
                )}
              >
                <r.icon className="size-4" />
              </span>
              <span className="min-w-0 flex-1">
                <Link href={r.href} className="block truncate text-[14px] font-medium hover:underline">
                  {r.title}
                </Link>
                <span className="block truncate text-[12px] text-ink-2">{r.sub}</span>
              </span>
              <span className="hidden shrink-0 text-[12px] text-ink-2 tabular md:block">{r.meta}</span>
              <Button asChild size="sm" variant={i === 0 ? "primary" : "secondary"} className="shrink-0">
                <Link href={r.href} aria-label={`${r.action} ${r.title}`}>
                  {r.action}
                </Link>
              </Button>
            </li>
          ))}
        </ul>
      )}
    </Widget>
  );
}

// Where every document and form sits, from upload to published.
export function PipelineWidget({ docs, forms, className }: { docs: DocumentSummary[]; forms: FormSummary[]; className?: string }) {
  const reduce = useReducedMotion();
  const stages = [
    { label: "Uploaded", value: docs.filter((d) => d.status === "Uploaded" || d.status === "Failed").length, style: "border border-rule-strong" },
    { label: "Analysing", value: docs.filter((d) => d.status === "Analyzing").length, style: "hatch" },
    { label: "In review", value: forms.filter((f) => f.status === "Draft").length, style: "bg-ink/40" },
    { label: "Published", value: forms.filter((f) => f.status === "Published").length, style: "bg-ink" },
  ];
  const max = Math.max(1, ...stages.map((s) => s.value));

  return (
    <Widget title="Pipeline" href="/documents" linkLabel="Open all documents" className={className}>
      <ul className="space-y-4">
        {stages.map((s, i) => (
          <li key={s.label}>
            <div className="flex items-baseline justify-between text-[13px]">
              <span className="text-ink-2">{s.label}</span>
              <span className="font-medium tabular">{s.value}</span>
            </div>
            <div className="mt-1.5 h-3 rounded-full bg-surface-2">
              <motion.div
                className={cn("h-full rounded-full", s.style)}
                initial={reduce ? false : { width: 0 }}
                animate={{ width: s.value ? `${Math.max(6, (s.value / max) * 100)}%` : 0 }}
                transition={{ duration: 0.6, delay: i * 0.06, ease: [0.16, 1, 0.3, 1] }}
              />
            </div>
          </li>
        ))}
      </ul>
      <p className="mt-5 flex items-center gap-2 text-[12px] text-ink-2">
        <FileText className="size-3.5" />
        {docs.length} {docs.length === 1 ? "document" : "documents"}, {forms.length} {forms.length === 1 ? "form" : "forms"}
      </p>
    </Widget>
  );
}
