"use client";

import Link from "next/link";
import { useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArrowDown, ArrowUp, Check, ChevronsUpDown, CopyPlus, Loader2, Download, Eye, FilePlus2, FileUp, Files, Inbox, ListChecks, RotateCw, Search, SquarePen, Trash2, Users } from "lucide-react";
import { ShareDialog } from "@/components/editor/share-dialog";
import { api } from "@/lib/api";
import { downloadFormJson, duplicateForm, importFormJson } from "@/lib/form-json";
import { useShake } from "@/components/ui/action";
import { errorText, keys, useDeleteItem, useDocuments, useForms } from "@/lib/queries";
import { useHydrated } from "@/lib/use-hydrated";
import type { DocumentStatus, FormStatus } from "@/lib/form-schema";
import { cn, formatBytes, formatDate, timeAgo } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Badge, EmptyState, Skeleton, Tooltip } from "@/components/ui/misc";
import { ConfirmDialog } from "@/components/ui/menu";
import { PageHeader } from "@/components/page-header";

// One column of a list: header text, how to render the cell, and whether it hides on small screens.
// A column with sortBy can be sorted by clicking its header.
interface Col<T> {
  key: string;
  header: string;
  cell: (row: T) => React.ReactNode;
  className?: string;
  sortBy?: (row: T) => string | number;
}

type Sort = { key: string; desc: boolean } | null;

// A table on wide screens and stacked cards on phones, with search, empty, loading and error states.
function List<T extends { id: string }>({
  rows,
  cols,
  search,
  primary,
  href,
  actions,
  actionsWidth,
  loading,
  error,
  onRetry,
  empty,
}: {
  rows: T[];
  cols: Col<T>[];
  search: (row: T) => string;
  primary: (row: T) => string;
  href: (row: T) => string;
  actions: (row: T) => React.ReactNode;
  /** Width class for the actions column: the table has a fixed layout, so it must fit the icons. */
  actionsWidth: string;
  loading: boolean;
  error: unknown;
  onRetry: () => void;
  empty: React.ReactNode;
}) {
  const [q, setQ] = useState("");
  // null keeps the order the page chose (newest first).
  const [sort, setSort] = useState<Sort>(null);
  const sortable = useMemo(() => [{ key: "name", header: "Name", sortBy: (r: T) => primary(r).toLowerCase() }, ...cols.filter((c) => c.sortBy)], [cols, primary]);
  const shown = useMemo(() => {
    const found = rows.filter((r) => search(r).toLowerCase().includes(q.trim().toLowerCase()));
    const by = sort && sortable.find((c) => c.key === sort.key)?.sortBy;
    if (!by || !sort) return found;
    return [...found].sort((a, b) => {
      const x = by(a), y = by(b);
      const order = typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y));
      return sort.desc ? -order : order;
    });
  }, [rows, q, search, sort, sortable]);
  // Click once for A to Z (or smallest first), again to reverse, a third time for the default order.
  const toggle = (key: string) =>
    setSort((s) => (s?.key !== key ? { key, desc: key === "updated" || key === "date" } : s.desc === (key === "updated" || key === "date") ? { key, desc: !s.desc } : null));

  if (loading)
    return (
      <div className="space-y-2">
        {Array.from({ length: 5 }, (_, i) => (
          <Skeleton key={i} className="h-14 rounded-[var(--radius-control)]" />
        ))}
      </div>
    );
  if (error)
    return (
      <EmptyState
        icon={RotateCw}
        title="Couldn't load the list"
        action={
          <Button variant="secondary" onClick={onRetry}>
            <RotateCw />
            Try again
          </Button>
        }
      >
        {errorText(error)}
      </EmptyState>
    );
  if (rows.length === 0) return <>{empty}</>;

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center gap-2">
      <label className="flex h-10 w-full max-w-sm items-center gap-2.5 rounded-[var(--radius-control)] border border-rule px-3 focus-within:border-ink">
        <Search className="size-4 shrink-0 text-ink-2" />
        <span className="sr-only">Search</span>
        <input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search by name"
          className="h-full min-w-0 flex-1 bg-transparent text-[14px] placeholder:text-ink-3 focus:outline-none"
        />
      </label>
      {/* Phones have no table headers to click, so they get a menu. */}
      <label className="flex items-center gap-2 text-[13px] text-ink-2 md:hidden">
        Sort by
        <select
          value={sort ? `${sort.key}:${sort.desc ? "desc" : "asc"}` : ""}
          onChange={(e) => {
            const [key, dir] = e.target.value.split(":");
            setSort(key ? { key, desc: dir === "desc" } : null);
          }}
          className="h-9 rounded-[var(--radius-control)] border border-rule bg-surface px-2 text-[13px] text-ink"
        >
          <option value="">Newest first</option>
          {sortable.flatMap((c) => [
            <option key={`${c.key}:asc`} value={`${c.key}:asc`}>
              {c.header} (A to Z, low to high)
            </option>,
            <option key={`${c.key}:desc`} value={`${c.key}:desc`}>
              {c.header} (Z to A, high to low)
            </option>,
          ])}
        </select>
      </label>
      </div>

      {shown.length === 0 ? (
        <p className="py-10 text-center text-[14px] text-ink-2">Nothing matches &ldquo;{q}&rdquo;.</p>
      ) : (
        <>
          {/* Wide screens: a table */}
          <div className="hidden overflow-hidden rounded-[var(--radius-panel)] border border-rule md:block">
            <table className="w-full table-fixed text-[14px]">
              <thead className="bg-surface-2 text-left text-[12px] text-ink-2">
                <tr>
                  <SortHeader label="Name" sortKey="name" sort={sort} onSort={toggle} />
                  {cols.map((c) =>
                    c.sortBy ? (
                      <SortHeader key={c.key} label={c.header} sortKey={c.key} sort={sort} onSort={toggle} className={c.className} />
                    ) : (
                      <th key={c.key} className={cn("px-4 py-2.5 font-medium", c.className)}>
                        {c.header}
                      </th>
                    ),
                  )}
                  <th className={cn("px-4 py-2.5", actionsWidth)}>
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {shown.map((r) => (
                  <tr key={r.id} className="border-t border-rule transition-colors hover:bg-surface-2/60">
                    <td className="px-4 py-3">
                      <Link href={href(r)} title={primary(r)} className="block truncate font-medium hover:underline">
                        {primary(r)}
                      </Link>
                    </td>
                    {cols.map((c) => (
                      <td key={c.key} className={cn("truncate px-4 py-3 text-ink-2", c.className)}>
                        {c.cell(r)}
                      </td>
                    ))}
                    <td className="px-2 py-2">
                      <div className="flex justify-end gap-0.5">{actions(r)}</div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Phones: cards */}
          <ul className="space-y-2.5 md:hidden">
            {shown.map((r) => (
              <li key={r.id} className="rounded-[var(--radius-panel)] border border-rule p-4">
                <Link href={href(r)} className="block min-w-0 font-medium [overflow-wrap:anywhere]">
                  {primary(r)}
                </Link>
                <dl className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[13px] text-ink-2">
                  {cols.map((c) => (
                    <div key={c.key} className="flex min-w-0 max-w-full gap-1">
                      <dt className="shrink-0 text-ink-3">{c.header}:</dt>
                      <dd className="min-w-0 [overflow-wrap:anywhere]">{c.cell(r)}</dd>
                    </div>
                  ))}
                </dl>
                {/* On phones the actions get their own row, so the name keeps the full width. */}
                <div className="-mb-1.5 -ml-2 mt-2 flex flex-wrap border-t border-rule pt-1.5">{actions(r)}</div>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

function SortHeader({ label, sortKey, sort, onSort, className }: { label: string; sortKey: string; sort: Sort; onSort: (key: string) => void; className?: string }) {
  const on = sort?.key === sortKey;
  const Icon = !on ? ChevronsUpDown : sort.desc ? ArrowDown : ArrowUp;
  return (
    <th aria-sort={on ? (sort.desc ? "descending" : "ascending") : "none"} className={cn("px-2 py-1.5 font-medium", className)}>
      <button
        type="button"
        onClick={() => onSort(sortKey)}
        className={cn(
          "group inline-flex items-center gap-1 rounded-[var(--radius-control)] px-2 py-1 transition-colors hover:bg-surface hover:text-ink",
          on && "text-ink",
        )}
      >
        {label}
        <Icon className={cn("size-3.5", on ? "opacity-100" : "opacity-40 group-hover:opacity-100")} />
      </button>
    </th>
  );
}

// state "busy" shows a spinner and blocks clicks; "done" shows a tick for a moment.
function IconAction({
  label,
  href,
  onClick,
  children,
  danger,
  state,
}: {
  label: string;
  href?: string;
  onClick?: () => void;
  children: React.ReactNode;
  danger?: boolean;
  state?: "busy" | "done";
}) {
  const cls = cn(
    "grid size-9 place-items-center rounded-[var(--radius-control)] transition-colors [&_svg]:size-4",
    danger ? "text-ink-2 hover:bg-danger-tint hover:text-danger" : "text-ink-2 hover:bg-surface-2 hover:text-ink",
  );
  return (
    <Tooltip content={label}>
      {href ? (
        <Link href={href} className={cls} aria-label={label}>
          {children}
        </Link>
      ) : (
        <button type="button" onClick={onClick} className={cls} aria-label={state === "busy" ? `${label}: working` : state === "done" ? `${label}: done` : label} aria-busy={state === "busy" || undefined} disabled={state === "busy"}>
          {state === "busy" ? <Loader2 className="animate-spin" /> : state === "done" ? <Check className="animate-[pop_250ms_var(--ease-spring)] text-success" /> : children}
        </button>
      )}
    </Tooltip>
  );
}

const docTone: Record<DocumentStatus, "neutral" | "warning" | "success" | "danger"> = {
  Uploaded: "neutral",
  Analyzing: "warning",
  Analyzed: "success",
  Failed: "danger",
};
const docLabel: Record<DocumentStatus, string> = { Uploaded: "Not analysed", Analyzing: "Analysing", Analyzed: "Analysed", Failed: "Failed" };
const formTone: Record<FormStatus, "neutral" | "success"> = { Draft: "neutral", Published: "success" };

function useConfirmDelete() {
  const del = useDeleteItem();
  const [target, setTarget] = useState<{ kind: "document" | "form"; id: string; name: string } | null>(null);
  const dialog = (
    <ConfirmDialog
      open={!!target}
      onOpenChange={(o) => !o && setTarget(null)}
      title={`Delete this ${target?.kind ?? "item"}?`}
      description={
        target?.kind === "document"
          ? `"${target.name}" will be removed. Forms made from it are kept but lose the link to the original. This can't be undone.`
          : `"${target?.name}" and its submissions will be removed. This can't be undone.`
      }
      confirmLabel={`Delete ${target?.kind ?? ""}`}
      onConfirm={() => target && del.mutate(target)}
    />
  );
  return { ask: setTarget, dialog };
}

export function DocumentList() {
  const hydrated = useHydrated();
  const docs = useDocuments();
  const { ask, dialog } = useConfirmDelete();
  const rows = [...(docs.data ?? [])].sort((a, b) => b.uploadedAt.localeCompare(a.uploadedAt));

  return (
    <div>
      <PageHeader
        title="Documents"
        description="Everything you have uploaded. Open one to check how it was read and analyse it with AI."
        actions={
          <Button asChild className="h-10">
            <Link href="/documents/new">
              <FilePlus2 />
              Upload document
            </Link>
          </Button>
        }
      />
      <div className="px-4 py-6 sm:px-6 lg:px-9 lg:py-8">
        <List
          rows={rows}
          loading={!hydrated || docs.isLoading}
          error={docs.error}
          onRetry={() => docs.refetch()}
          search={(d) => d.fileName}
          primary={(d) => d.fileName}
          href={(d) => `/documents/${d.id}`}
          cols={[
            { key: "status", header: "Status", cell: (d) => <Badge tone={docTone[d.status]}>{docLabel[d.status]}</Badge>, className: "w-32", sortBy: (d) => docLabel[d.status] },
            { key: "type", header: "Type", cell: (d) => (d.contentType.includes("pdf") ? "PDF" : "Word"), className: "w-20" },
            { key: "size", header: "Size", cell: (d) => <span className="tabular">{formatBytes(d.sizeBytes)}</span>, className: "w-24 hidden xl:table-cell", sortBy: (d) => d.sizeBytes },
            { key: "blocks", header: "Blocks", cell: (d) => <span className="tabular">{d.blockCount}</span>, className: "w-20 hidden xl:table-cell" },
            { key: "date", header: "Uploaded", cell: (d) => formatDate(d.uploadedAt), className: "w-32", sortBy: (d) => d.uploadedAt },
          ]}
          actionsWidth="w-28"
          actions={(d) => (
            <>
              {d.latestFormId && (
                <IconAction label="Open form" href={`/forms/${d.latestFormId}/edit`}>
                  <SquarePen />
                </IconAction>
              )}
              <IconAction label="Delete document" danger onClick={() => ask({ kind: "document", id: d.id, name: d.fileName })}>
                <Trash2 />
              </IconAction>
            </>
          )}
          empty={
            <EmptyState
              icon={Files}
              title="No documents yet"
              action={
                <Button asChild>
                  <Link href="/documents/new">
                    <FilePlus2 />
                    Upload document
                  </Link>
                </Button>
              }
            >
              Upload a Word or PDF document to turn it into a form.
            </EmptyState>
          }
        />
      </div>
      {dialog}
    </div>
  );
}

export function FormList() {
  const hydrated = useHydrated();
  const forms = useForms();
  const { ask, dialog } = useConfirmDelete();
  const router = useRouter();
  const qc = useQueryClient();
  const fileInput = useRef<HTMLInputElement>(null);
  const [importing, setImporting] = useState(false);
  const [importScope, shakeImport] = useShake<HTMLDivElement>();
  const [shareFor, setShareFor] = useState<string | null>(null);
  // Which row action is working or just finished, e.g. { "duplicate:<id>": "busy" }.
  const [rowState, setRowState] = useState<Record<string, "busy" | "done">>({});
  // A ref, not state, guards against a second click: two quick clicks arrive before a re-render.
  const running = useRef(new Set<string>());
  async function rowAction(key: string, work: () => Promise<void>) {
    if (running.current.has(key)) return;
    running.current.add(key);
    setRowState((r) => ({ ...r, [key]: "busy" }));
    try {
      await work();
      setRowState((r) => ({ ...r, [key]: "done" }));
      setTimeout(() => setRowState((r) => without(r, key)), 1200);
    } catch {
      setRowState((r) => without(r, key));
    } finally {
      running.current.delete(key);
    }
  }

  const duplicate = (id: string) =>
    rowAction(`duplicate:${id}`, async () => {
      try {
        const f = await api.getForm(id);
        const copy = await duplicateForm(f.definition, f.documentId);
        qc.invalidateQueries({ queryKey: keys.forms });
        toast.success("Form duplicated", { description: `“${copy.title}” is a new draft.` });
      } catch (e) {
        toast.error("Couldn't duplicate the form", { description: errorText(e) });
        throw e;
      }
    });

  const download = (id: string) =>
    rowAction(`download:${id}`, async () => {
      try {
        downloadFormJson((await api.getForm(id)).definition);
      } catch (e) {
        toast.error("Couldn't download the JSON", { description: errorText(e) });
        throw e;
      }
    });

  async function importFile(file: File | undefined) {
    if (!file) return;
    setImporting(true);
    try {
      const created = await importFormJson(file);
      qc.invalidateQueries({ queryKey: keys.forms });
      toast.success("Form imported", { description: `“${created.title}” is a new draft.` });
      router.push(`/forms/${created.id}/edit`);
    } catch (e) {
      toast.error("Couldn't import the form", { description: e instanceof Error && !("status" in e) ? e.message : errorText(e) });
      shakeImport();
    } finally {
      setImporting(false);
      if (fileInput.current) fileInput.current.value = "";
    }
  }
  const rows = [...(forms.data ?? [])].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

  return (
    <div>
      <PageHeader
        title="Forms"
        description="Drafts are waiting for review. Published forms can be filled in."
        actions={
          <>
            <input ref={fileInput} type="file" accept=".json,application/json" className="sr-only" tabIndex={-1} aria-hidden onChange={(e) => importFile(e.target.files?.[0])} />
            <div ref={importScope}>
              <Button variant="secondary" className="h-10" loading={importing} onClick={() => fileInput.current?.click()}>
                {!importing && <FileUp />}
                Import JSON
              </Button>
            </div>
            <Button asChild className="h-10">
              <Link href="/documents/new">
                <FilePlus2 />
                Upload document
              </Link>
            </Button>
          </>
        }
      />
      <div className="px-4 py-6 sm:px-6 lg:px-9 lg:py-8">
        <List
          rows={rows}
          loading={!hydrated || forms.isLoading}
          error={forms.error}
          onRetry={() => forms.refetch()}
          search={(f) => `${f.title} ${f.documentName ?? ""}`}
          primary={(f) => f.title}
          href={(f) => (f.status === "Draft" && canEdit(f.role) ? `/forms/${f.id}/edit` : `/forms/${f.id}`)}
          cols={[
            { key: "status", header: "Status", cell: (f) => (
                <span className="flex flex-wrap items-center gap-1.5">
                  <Badge tone={formTone[f.status]}>{f.status}</Badge>
                  {f.role !== "owner" && (
                    <Tooltip content={f.ownerEmail ? `Shared by ${f.ownerEmail}` : "Shared with you"}>
                      <Badge tone="neutral" className="capitalize">{f.role}</Badge>
                    </Tooltip>
                  )}
                </span>
              ),
              className: "w-36",
              sortBy: (f) => f.status,
            },
            { key: "source", header: "Source", cell: (f) => <span title={f.documentName ?? undefined}>{f.documentName ?? "None"}</span>, className: "hidden w-44 xl:table-cell" },
            { key: "version", header: "Version", cell: (f) => <span className="tabular">v{f.version}</span>, className: "hidden w-20 2xl:table-cell" },
            { key: "fields", header: "Fields", cell: (f) => <span className="tabular">{f.fieldCount}</span>, className: "w-20", sortBy: (f) => f.fieldCount },
            { key: "updated", header: "Updated", cell: (f) => timeAgo(f.updatedAt), className: "w-28", sortBy: (f) => f.updatedAt },
          ]}
          actionsWidth="w-72"
          actions={(f) => (
            <>
              <IconAction label="Preview and fill" href={`/forms/${f.id}`}>
                <Eye />
              </IconAction>
              {canEdit(f.role) && (
                <IconAction label="Edit form" href={`/forms/${f.id}/edit`}>
                  <SquarePen />
                </IconAction>
              )}
              <IconAction label="Responses" href={`/forms/${f.id}/responses`}>
                <Inbox />
              </IconAction>
              {f.role === "owner" && (
                <IconAction label="Share" onClick={() => setShareFor(f.id)}>
                  <Users />
                </IconAction>
              )}
              <IconAction label="Duplicate form" state={rowState[`duplicate:${f.id}`]} onClick={() => duplicate(f.id)}>
                <CopyPlus />
              </IconAction>
              <IconAction label="Download JSON" state={rowState[`download:${f.id}`]} onClick={() => download(f.id)}>
                <Download />
              </IconAction>
              {f.role === "owner" && (
                <IconAction label="Delete form" danger onClick={() => ask({ kind: "form", id: f.id, name: f.title })}>
                  <Trash2 />
                </IconAction>
              )}
            </>
          )}
          empty={
            <EmptyState
              icon={ListChecks}
              title="No forms yet"
              action={
                <Button asChild>
                  <Link href="/documents/new">
                    <FilePlus2 />
                    Upload document
                  </Link>
                </Button>
              }
            >
              Forms appear here after you analyse a document with AI.
            </EmptyState>
          }
        />
      </div>
      {dialog}
      <ShareDialog formId={shareFor} open={!!shareFor} onOpenChange={(o) => !o && setShareFor(null)} />
    </div>
  );
}

const canEdit = (role: string) => role === "owner" || role === "editor";

function without<T>(obj: Record<string, T>, key: string) {
  const next = { ...obj };
  delete next[key];
  return next;
}
