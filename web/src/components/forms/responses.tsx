"use client";

import Link from "next/link";
import { use } from "react";
import { useQuery } from "@tanstack/react-query";
import { Download, Inbox, RotateCw } from "lucide-react";
import { api } from "@/lib/api";
import { richToText } from "@/lib/rich-text";
import { errorText, useForm } from "@/lib/queries";
import { useHydrated } from "@/lib/use-hydrated";
import type { FormField, Submission } from "@/lib/form-schema";
import { formatDate, timeAgo } from "@/lib/utils";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { EmptyState, Skeleton } from "@/components/ui/misc";

// The answers a form has collected, for its owner and the people it is shared with. People who
// may only fill it in get 404 from the API, as for anything they can't see.
export function Responses({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const hydrated = useHydrated();
  const form = useForm(id);
  const subs = useQuery({ queryKey: ["submissions", id], queryFn: () => api.submissions(id) });

  const loading = !hydrated || form.isLoading || subs.isLoading;
  const error = form.error ?? subs.error;
  const fields = (form.data?.definition.sections ?? []).flatMap((s) => s.fields).filter((f) => f.type !== "static_text");
  const rows = subs.data ?? [];

  return (
    <div>
      <PageHeader
        back={{ href: "/forms", label: "Forms" }}
        title={form.data ? `Responses: ${form.data.title}` : "Responses"}
        description={rows.length ? `${rows.length} response${rows.length === 1 ? "" : "s"}, newest first.` : undefined}
        actions={
          rows.length > 0 && (
            <Button variant="secondary" className="h-10" onClick={() => downloadCsv(form.data!.title, fields, rows)}>
              <Download />
              Download CSV
            </Button>
          )
        }
      />
      <div className="px-4 py-6 sm:px-6 lg:px-9 lg:py-8">
        {loading ? (
          <Skeleton className="h-64 rounded-[var(--radius-panel)]" />
        ) : error ? (
          <EmptyState
            icon={RotateCw}
            title="Couldn't load the responses"
            action={
              <Button variant="secondary" onClick={() => void Promise.all([form.refetch(), subs.refetch()])}>
                <RotateCw />
                Try again
              </Button>
            }
          >
            {errorText(error)}
          </EmptyState>
        ) : rows.length === 0 ? (
          <EmptyState
            icon={Inbox}
            title="No responses yet"
            action={
              <Button asChild variant="secondary">
                <Link href={`/forms/${id}`}>Open the form</Link>
              </Button>
            }
          >
            {form.data?.status === "Published" ? "Answers appear here as people send them." : "Publish the form so people can fill it in."}
          </EmptyState>
        ) : (
          <div className="overflow-x-auto rounded-[var(--radius-panel)] border border-rule">
            <table className="min-w-full text-[13px]">
              <thead className="bg-surface-2 text-left text-[12px] text-ink-2">
                <tr>
                  <th className="sticky left-0 bg-surface-2 px-4 py-2.5 font-medium whitespace-nowrap">Sent</th>
                  <th className="px-4 py-2.5 font-medium whitespace-nowrap">By</th>
                  {fields.map((f) => (
                    <th key={f.id} className="max-w-56 px-4 py-2.5 font-medium" title={f.label}>
                      <span className="line-clamp-2">{f.label || f.id}</span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id} className="border-t border-rule align-top">
                    <td className="sticky left-0 bg-surface px-4 py-2.5 whitespace-nowrap" title={formatDate(r.submittedAt)}>
                      {timeAgo(r.submittedAt)}
                      <span className="ml-1.5 text-ink-3">v{r.formVersion}</span>
                    </td>
                    <td className="px-4 py-2.5 whitespace-nowrap text-ink-2">{r.submittedBy ?? "Anonymous"}</td>
                    {fields.map((f) => (
                      <td key={f.id} className="max-w-56 px-4 py-2.5">
                        <span className="line-clamp-3 [overflow-wrap:anywhere]">{show(f, r.data[f.id])}</span>
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

// One answer as plain text. Choices show their labels; a drawn signature shows "Signed".
function show(f: FormField, v: unknown): string {
  if (v == null || v === "" || (Array.isArray(v) && v.length === 0)) return "";
  const label = (x: unknown) => f.options?.find((o) => o.value === x)?.label ?? String(x);
  if (f.type === "signature") return typeof v === "string" && v.startsWith("typed:") ? `Signed: ${v.slice(6)}` : "Signed";
  if (f.type === "checkbox") return v === true ? "Yes" : "";
  if (f.type === "rich_text" && typeof v === "string") return richToText(v);
  if (Array.isArray(v) && (f.type === "table" || f.type === "repeating_table")) {
    const cols = (f.columns ?? []).filter((c) => c.type !== "static");
    return v
      .map((row) => cols.map((c) => (row as Record<string, unknown>)[c.id]).filter((x) => x != null && x !== "").join(" / "))
      .filter(Boolean)
      .join("; ");
  }
  if (Array.isArray(v)) return v.map(label).join(", ");
  return label(v);
}

function downloadCsv(title: string, fields: FormField[], rows: Submission[]) {
  // A leading =, +, - or @ would make a spreadsheet run the cell as a formula.
  const cell = (s: string) => {
    const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
    return `"${safe.replace(/"/g, '""')}"`;
  };
  const head = ["Sent", "By", "Version", ...fields.map((f) => f.label || f.id)];
  const body = rows.map((r) => [r.submittedAt, r.submittedBy ?? "", String(r.formVersion), ...fields.map((f) => show(f, r.data[f.id]))]);
  const csv = [head, ...body].map((line) => line.map(cell).join(",")).join("\r\n");
  const url = URL.createObjectURL(new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = `${title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "form"}-responses.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
