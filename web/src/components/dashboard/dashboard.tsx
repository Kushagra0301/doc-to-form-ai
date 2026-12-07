"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { ArrowDownUp, Blocks, FileStack, Plus, RotateCw, Rows3, Search, SlidersHorizontal, TextCursorInput } from "lucide-react";
import { API_URL } from "@/lib/api";
import { useDocuments, useForms } from "@/lib/queries";
import { useHydrated } from "@/lib/use-hydrated";
import type { DocumentSummary, FormSummary } from "@/lib/form-schema";
import { formatBytes, timeAgo } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import {
  Menu,
  MenuCheckItem,
  MenuContent,
  MenuLabel,
  MenuRadioGroup,
  MenuRadioItem,
  MenuTrigger,
} from "@/components/ui/menu";
import { Board, type BoardColumn, type BoardItem } from "./board";
import { BigNumber, Gauge, WeekChart } from "./stats";

type Sort = "newest" | "oldest" | "name";
type Source = "word" | "pdf" | "none";

const shortDate = (iso: string) => new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "short" }).format(new Date(iso));

function docItem(d: DocumentSummary): BoardItem {
  const kind = d.contentType.includes("pdf") ? "PDF" : "Word document";
  const state =
    d.status === "Failed" ? `Analysis failed: ${d.error ?? "try again"}` : d.status === "Analyzing" ? "AI is reading it now" : "Ready to analyse with AI";
  return {
    kind: "document",
    id: d.id,
    title: d.fileName,
    description: `${kind}, ${formatBytes(d.sizeBytes)}. ${state}.`,
    date: shortDate(d.uploadedAt),
    sortDate: d.uploadedAt,
    href: `/documents/${d.id}`,
    stats: [
      { icon: Blocks, label: "blocks", value: d.blockCount },
      { icon: FileStack, label: "pages", value: d.pageCount },
    ],
  };
}

function formItem(f: FormSummary): BoardItem {
  return {
    kind: "form",
    id: f.id,
    title: f.title,
    description: f.documentName ? `Made from ${f.documentName}` : "Built without a source document",
    date: f.status === "Published" && f.publishedAt ? shortDate(f.publishedAt) : shortDate(f.updatedAt),
    sortDate: f.updatedAt,
    href: f.status === "Draft" ? `/forms/${f.id}/edit` : `/forms/${f.id}`,
    stats: [
      { icon: Rows3, label: "sections", value: f.sectionCount },
      { icon: TextCursorInput, label: "fields", value: f.fieldCount },
    ],
    details: { source: f.documentName, updated: timeAgo(f.updatedAt), version: f.version },
  };
}

function sourceOf(name?: string | null): Source {
  if (!name) return "none";
  return name.toLowerCase().endsWith(".pdf") ? "pdf" : "word";
}

export function Dashboard() {
  const docs = useDocuments();
  const forms = useForms();
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<Sort>("newest");
  const [sources, setSources] = useState<Record<Source, boolean>>({ word: true, pdf: true, none: true });

  const hydrated = useHydrated();
  const loading = !hydrated || docs.isLoading || forms.isLoading;
  const failed = hydrated && (docs.isError || forms.isError);

  const columns = useMemo<BoardColumn[]>(() => {
    const q = query.trim().toLowerCase();
    const keep = (i: BoardItem, src: Source) =>
      sources[src] && (!q || i.title.toLowerCase().includes(q) || i.description.toLowerCase().includes(q));
    const order = (items: BoardItem[]) =>
      [...items].sort((a, b) =>
        sort === "name" ? a.title.localeCompare(b.title) : sort === "newest" ? b.sortDate.localeCompare(a.sortDate) : a.sortDate.localeCompare(b.sortDate),
      );

    const d = docs.data ?? [];
    const f = forms.data ?? [];
    const pick = (list: DocumentSummary[]) => order(list.map(docItem).filter((i, n) => keep(i, sourceOf(list[n].fileName))));
    const pickForms = (list: FormSummary[]) => order(list.map(formItem).filter((i, n) => keep(i, sourceOf(list[n].documentName))));

    return [
      {
        id: "uploaded",
        title: "Uploaded",
        items: pick(d.filter((x) => x.status === "Uploaded" || x.status === "Failed")),
        empty: q ? "No matches" : (
          <span>
            Nothing waiting.{" "}
            <Link href="/documents/new" className="text-ink underline">
              Upload a document
            </Link>
          </span>
        ),
      },
      { id: "analysing", title: "Analysing", items: pick(d.filter((x) => x.status === "Analyzing")), empty: q ? "No matches" : "No analysis running" },
      { id: "draft", title: "In review", items: pickForms(f.filter((x) => x.status === "Draft")), empty: q ? "No matches" : "No drafts to review" },
      {
        id: "published",
        title: "Published",
        items: pickForms(f.filter((x) => x.status === "Published")),
        muted: true,
        empty: q ? "No matches" : "No published forms yet",
      },
    ];
  }, [docs.data, forms.data, query, sort, sources]);

  // The draft you touched last gets the dark "pick up where you left off" card.
  const featuredId = useMemo(
    () => [...(forms.data ?? [])].filter((f) => f.status === "Draft").sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0]?.id,
    [forms.data],
  );

  const f = forms.data ?? [];
  const published = f.filter((x) => x.status === "Published").length;
  const drafts = f.length - published;
  const fields = f.reduce((n, x) => n + x.fieldCount, 0);
  const publishedPct = f.length ? Math.round((published / f.length) * 100) : 0;

  return (
    <div>
      <div className="bg-band">
        {/* Toolbar */}
        <div className="flex flex-wrap items-center gap-x-2 gap-y-3 px-4 pt-5 sm:px-6 lg:px-9 lg:pt-7">
          <label className="flex h-10 min-w-0 flex-1 basis-full items-center gap-3 sm:basis-auto">
            <Search className="size-5 shrink-0 text-ink" />
            <span className="sr-only">Search documents and forms</span>
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search documents and forms..."
              className="h-full min-w-0 flex-1 bg-transparent text-[14px] text-ink placeholder:text-ink-3 focus:outline-none"
            />
          </label>

          <div className="flex items-center gap-1 sm:gap-2">
            <Menu>
              <MenuTrigger asChild>
                <Button variant="ghost" className="px-2.5 font-normal hover:bg-ink/5">
                  <ArrowDownUp />
                  Sort by
                </Button>
              </MenuTrigger>
              <MenuContent>
                <MenuRadioGroup value={sort} onValueChange={(v) => setSort(v as Sort)}>
                  <MenuRadioItem value="newest">Newest first</MenuRadioItem>
                  <MenuRadioItem value="oldest">Oldest first</MenuRadioItem>
                  <MenuRadioItem value="name">Name, A to Z</MenuRadioItem>
                </MenuRadioGroup>
              </MenuContent>
            </Menu>

            <Menu>
              <MenuTrigger asChild>
                <Button variant="ghost" className="px-2.5 font-normal hover:bg-ink/5">
                  <SlidersHorizontal />
                  Filters
                  {Object.values(sources).some((v) => !v) && <span className="size-1.5 rounded-full bg-ink" />}
                </Button>
              </MenuTrigger>
              <MenuContent>
                <MenuLabel>Source file</MenuLabel>
                {(
                  [
                    ["word", "Word documents"],
                    ["pdf", "PDFs"],
                    ["none", "Forms without a source"],
                  ] as const
                ).map(([key, label]) => (
                  <MenuCheckItem
                    key={key}
                    checked={sources[key]}
                    onCheckedChange={(v) => setSources((s) => ({ ...s, [key]: !!v }))}
                    onSelect={(e) => e.preventDefault()}
                  >
                    {label}
                  </MenuCheckItem>
                ))}
              </MenuContent>
            </Menu>
          </div>

          <Button asChild className="ml-auto h-10 rounded-[10px] px-4">
            <Link href="/documents/new">
              <Plus />
              <span className="sm:hidden">Upload</span>
              <span className="hidden sm:inline">Upload document</span>
            </Link>
          </Button>
        </div>

        {/* Numbers */}
        {failed ? (
          <div className="px-4 py-10 sm:px-6 lg:px-9">
            <p className="font-medium">Can&apos;t reach the API at {API_URL}</p>
            <p className="mt-1 max-w-[60ch] text-[13px] text-ink-2">
              Start it with <code className="font-mono text-[12px]">docker compose up</code> from the project folder, then try again.
            </p>
            <Button
              variant="secondary"
              className="mt-4"
              onClick={() => {
                docs.refetch();
                forms.refetch();
              }}
            >
              <RotateCw />
              Try again
            </Button>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-x-6 gap-y-8 px-4 pt-8 pb-8 sm:gap-y-9 sm:pt-10 sm:pb-9 sm:px-6 md:grid-cols-[1.3fr_1fr] lg:px-9 lg:pt-14 xl:grid-cols-[1.25fr_1fr_0.7fr_0.8fr] xl:items-end xl:gap-x-10">
            {loading ? (
              <>
                <div className="skeleton col-span-2 h-28 md:col-span-1" />
                <div className="skeleton col-span-2 h-28 md:col-span-1" />
                <div className="skeleton h-20" />
                <div className="skeleton h-20" />
              </>
            ) : (
              <>
                <div className="col-span-2 md:col-span-1">
                  <WeekChart docs={docs.data ?? []} forms={f} />
                </div>
                <div className="col-span-2 md:col-span-1">
                  <Gauge value={publishedPct} label="Forms published" />
                </div>
                <BigNumber value={drafts} label={<>Forms waiting<br />for review</>} href="/forms" />
                <BigNumber value={fields.toLocaleString("en-IN")} label={<>Fields suggested<br />by AI</>} href="/forms" />
              </>
            )}
          </div>
        )}
      </div>

      {/* Board */}
      <div className="px-4 pt-8 pb-12 sm:px-6 lg:px-9">
        {loading ? (
          <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-4">
            {Array.from({ length: 4 }, (_, i) => (
              <div key={i} className="space-y-3">
                <div className="skeleton h-8 w-32" />
                <div className="skeleton h-36 rounded-[var(--radius-panel)]" />
                <div className="skeleton h-36 rounded-[var(--radius-panel)]" />
              </div>
            ))}
          </div>
        ) : failed ? null : (
          <Board columns={columns} featuredId={featuredId} />
        )}
      </div>
    </div>
  );
}
