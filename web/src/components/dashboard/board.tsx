"use client";

import Link from "next/link";
import { useState } from "react";
import {
  ArrowRight,
  ArrowUpDown,
  Calendar,
  Clock,
  Download,
  EllipsisVertical,
  FileText,
  Sparkles,
  SquarePen,
  Trash2,
} from "lucide-react";
import { motion, useReducedMotion } from "framer-motion";
import { api } from "@/lib/api";
import { useDeleteItem } from "@/lib/queries";
import { cn } from "@/lib/utils";
import { Tooltip } from "@/components/ui/misc";
import { ConfirmDialog, Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from "@/components/ui/menu";

export interface BoardItem {
  kind: "document" | "form";
  id: string;
  title: string;
  description: string;
  date: string | null;
  sortDate: string;
  href: string;
  stats: { icon: React.ComponentType<{ className?: string }>; label: string; value: number }[];
  // Extra lines shown only on the featured (dark) card.
  details?: { source?: string | null; updated: string; version: number };
}

export interface BoardColumn {
  id: string;
  title: string;
  items: BoardItem[];
  muted?: boolean;
  empty: React.ReactNode;
}

export function Board({ columns, featuredId }: { columns: BoardColumn[]; featuredId?: string }) {
  return (
    <div className="board-scroll -mx-4 flex scroll-px-4 gap-4 overflow-x-auto px-4 pb-2 sm:-mx-6 sm:scroll-px-6 sm:px-6 md:mx-0 md:grid md:grid-cols-2 md:gap-5 md:overflow-visible md:px-0 xl:grid-cols-4">
      {columns.map((c) => (
        <Column key={c.id} column={c} featuredId={featuredId} />
      ))}
    </div>
  );
}

function Column({ column, featuredId }: { column: BoardColumn; featuredId?: string }) {
  const [reversed, setReversed] = useState(false);
  const items = reversed ? [...column.items].reverse() : column.items;

  return (
    <section className="w-[82vw] max-w-[340px] shrink-0 md:w-auto md:max-w-none" aria-label={column.title}>
      <header className="mb-4 flex items-center justify-between gap-2">
        <h2 className="truncate text-[20px] font-normal tracking-[-0.02em]">{column.title}</h2>
        <Tooltip content={reversed ? "Show newest first" : "Show oldest first"}>
          <button
            type="button"
            onClick={() => setReversed((r) => !r)}
            className="tabular flex h-8 shrink-0 items-center gap-1.5 rounded-[var(--radius-control)] border border-rule px-2 text-[14px] transition-colors hover:bg-surface-2"
            aria-label={`${column.items.length} items. Reverse order`}
          >
            {column.items.length}
            <ArrowUpDown className="size-4" />
          </button>
        </Tooltip>
      </header>

      <div className="flex flex-col gap-2.5">
        {items.length === 0 ? (
          <div className="grid min-h-28 place-items-center rounded-[var(--radius-panel)] border border-dashed border-rule px-4 py-6 text-center text-[13px] text-ink-3">
            {column.empty}
          </div>
        ) : (
          items.map((item, i) => (
            <Enter key={item.id} index={i}>
              {item.id === featuredId ? <FeaturedCard item={item} /> : <Card item={item} muted={column.muted} />}
            </Enter>
          ))
        )}
      </div>
    </section>
  );
}

function Card({ item, muted }: { item: BoardItem; muted?: boolean }) {
  return (
    <article
      className={cn(
        "group relative rounded-[var(--radius-panel)] border p-5 transition-colors duration-150",
        muted ? "border-transparent bg-card-muted hover:border-rule" : "border-rule bg-surface hover:border-rule-strong",
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <h3 className="min-w-0 truncate text-[15px] font-medium tracking-[-0.01em]">
          <Link href={item.href} className="after:absolute after:inset-0 after:rounded-[inherit] focus-visible:outline-none">
            {item.title}
          </Link>
        </h3>
        <CardMenu item={item} />
      </div>
      <p className="mt-2 line-clamp-2 text-[13px] leading-snug text-ink-2 [overflow-wrap:anywhere]">{item.description}</p>
      <Footer item={item} />
    </article>
  );
}

// The item you were last working on: inverted colours and a few more details.
function FeaturedCard({ item }: { item: BoardItem }) {
  return (
    <article className="relative rounded-[var(--radius-panel)] bg-invert p-5 text-invert-ink">
      <div className="flex items-start justify-between gap-2">
        <h3 className="min-w-0 truncate text-[15px] font-medium tracking-[-0.01em]">
          <Link href={item.href} className="after:absolute after:inset-0 after:rounded-[inherit] focus-visible:outline-none">
            {item.title}
          </Link>
        </h3>
        <CardMenu item={item} inverted />
      </div>
      <p className="mt-2 text-[13px] leading-snug text-invert-ink/85 [overflow-wrap:anywhere]">{item.description}</p>

      {item.details && (
        <ul className="mt-4 space-y-1.5 text-[12px] text-invert-ink/85">
          {item.details.source && (
            <li className="flex items-center gap-2">
              <FileText className="size-3.5 shrink-0" />
              <span className="truncate">{item.details.source}</span>
            </li>
          )}
          <li className="flex items-center gap-2">
            <Clock className="size-3.5 shrink-0" />
            Saved {item.details.updated} · version {item.details.version}
          </li>
        </ul>
      )}

      <div className="mt-4 flex items-center gap-2.5">
        <span className="grid size-8 place-items-center rounded-full bg-invert-ink/10">
          <SquarePen className="size-4" />
        </span>
        <span className="leading-tight">
          <span className="block text-[11px] text-invert-ink-2">Next step</span>
          <span className="block text-[13px]">Review and publish</span>
        </span>
        <ArrowRight className="ml-auto size-4" />
      </div>

      <Footer item={item} inverted />
    </article>
  );
}

function Footer({ item, inverted }: { item: BoardItem; inverted?: boolean }) {
  return (
    <div className="mt-4 flex items-center justify-between gap-2">
      <span
        className={cn(
          "inline-flex h-7 items-center gap-1.5 rounded-md border px-2 text-[11px] font-medium",
          inverted ? "border-invert-rule" : "border-rule",
        )}
      >
        <Calendar className="size-3.5" />
        {item.date ?? "No date"}
      </span>
      <span className="flex items-center gap-3 text-[12px]">
        {item.stats.map(({ icon: Icon, label, value }) => (
          <span key={label} className="tabular flex items-center gap-1" title={`${value} ${label}`}>
            <Icon className="size-3.5" />
            {value}
            <span className="sr-only">{label}</span>
          </span>
        ))}
      </span>
    </div>
  );
}

function CardMenu({ item, inverted }: { item: BoardItem; inverted?: boolean }) {
  const [confirm, setConfirm] = useState(false);
  const del = useDeleteItem();
  const noun = item.kind === "document" ? "document" : "form";

  return (
    <>
      <Menu>
        <MenuTrigger
          className={cn(
            "relative z-10 -mt-1 -mr-2 grid size-7 shrink-0 place-items-center rounded-md transition-colors",
            inverted ? "hover:bg-invert-ink/10" : "hover:bg-surface-2",
          )}
          aria-label={`Actions for ${item.title}`}
        >
          <EllipsisVertical className="size-4" />
        </MenuTrigger>
        <MenuContent>
          <MenuItem asChild>
            <Link href={item.href}>
              {item.kind === "document" ? <Sparkles /> : <SquarePen />}
              {item.kind === "document" ? "Open and analyse" : "Open form"}
            </Link>
          </MenuItem>
          {item.kind === "document" && (
            <MenuItem asChild>
              <a href={api.documentFileUrl(item.id, true)}>
                <Download />
                Download original
              </a>
            </MenuItem>
          )}
          <MenuSeparator />
          <MenuItem danger onSelect={() => setConfirm(true)}>
            <Trash2 />
            Delete {noun}
          </MenuItem>
        </MenuContent>
      </Menu>
      <ConfirmDialog
        open={confirm}
        onOpenChange={setConfirm}
        title={`Delete this ${noun}?`}
        description={
          item.kind === "document"
            ? `"${item.title}" will be removed. Forms made from it are kept but lose the link to the original. This can't be undone.`
            : `"${item.title}" and its submissions will be removed. This can't be undone.`
        }
        confirmLabel={`Delete ${noun}`}
        onConfirm={() => del.mutate({ kind: item.kind, id: item.id, name: item.title })}
      />
    </>
  );
}

// Cards ease in one after another on first load (a short stagger, skipped for reduced motion).
function Enter({ index, children }: { index: number; children: React.ReactNode }) {
  const reduce = useReducedMotion();
  if (reduce) return <>{children}</>;
  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1], delay: Math.min(index, 6) * 0.05 }}
    >
      {children}
    </motion.div>
  );
}
