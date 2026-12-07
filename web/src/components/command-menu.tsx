"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Dialog } from "radix-ui";
import { CornerDownLeft, FilePlus2, Files, FileText, LayoutDashboard, ListChecks, Moon, Search, SquarePen } from "lucide-react";
import { useDocuments, useForms } from "@/lib/queries";
import { useTheme } from "@/lib/theme";
import { cn } from "@/lib/utils";

// Ctrl+K (Cmd+K on Mac) opens a search over pages, documents and forms (React Bits "Command Menu").
// Other components open it with: window.dispatchEvent(new Event("open-command-menu")).
export function openCommandMenu() {
  window.dispatchEvent(new Event("open-command-menu"));
}

interface Item {
  id: string;
  group: "Go to" | "Forms" | "Documents" | "Actions";
  label: string;
  hint?: string;
  icon: React.ComponentType<{ className?: string }>;
  run: () => void;
}

export function CommandMenu() {
  const router = useRouter();
  const { toggle, theme } = useTheme();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [active, setActive] = useState(0);
  const list = useRef<HTMLDivElement>(null);
  const docs = useDocuments();
  const forms = useForms();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((o) => !o);
      }
    };
    const onOpen = () => setOpen(true);
    window.addEventListener("keydown", onKey);
    window.addEventListener("open-command-menu", onOpen);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("open-command-menu", onOpen);
    };
  }, []);

  const items = useMemo<Item[]>(() => {
    const go = (href: string) => () => router.push(href);
    const base: Item[] = [
      { id: "dash", group: "Go to", label: "Dashboard", icon: LayoutDashboard, run: go("/") },
      { id: "upload", group: "Go to", label: "Upload document", icon: FilePlus2, run: go("/documents/new") },
      { id: "docs", group: "Go to", label: "Documents", icon: Files, run: go("/documents") },
      { id: "forms", group: "Go to", label: "Forms", icon: ListChecks, run: go("/forms") },
      { id: "theme", group: "Actions", label: theme === "dark" ? "Switch to light theme" : "Switch to dark theme", icon: Moon, run: toggle },
    ];
    const f = (forms.data ?? []).map<Item>((x) => ({
      id: `f-${x.id}`,
      group: "Forms",
      label: x.title,
      hint: x.status === "Draft" ? "Draft" : `Published v${x.version}`,
      icon: SquarePen,
      run: go(x.status === "Draft" ? `/forms/${x.id}/edit` : `/forms/${x.id}`),
    }));
    const d = (docs.data ?? []).map<Item>((x) => ({
      id: `d-${x.id}`,
      group: "Documents",
      label: x.fileName,
      hint: `${x.blockCount} blocks`,
      icon: FileText,
      run: go(`/documents/${x.id}`),
    }));
    const all = [...base, ...f, ...d];
    const needle = q.trim().toLowerCase();
    return needle ? all.filter((i) => i.label.toLowerCase().includes(needle)) : all;
  }, [q, forms.data, docs.data, router, toggle, theme]);

  const groups = ["Go to", "Forms", "Documents", "Actions"] as const;
  const ordered = groups.flatMap((g) => items.filter((i) => i.group === g));
  const current = Math.min(active, Math.max(0, ordered.length - 1));

  function choose(i: Item) {
    setOpen(false);
    setQ("");
    i.run();
  }

  function onKeyDown(e: React.KeyboardEvent) {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const next = (current + (e.key === "ArrowDown" ? 1 : -1) + ordered.length) % Math.max(1, ordered.length);
      setActive(next);
      list.current?.querySelector(`[data-index="${next}"]`)?.scrollIntoView({ block: "nearest" });
    } else if (e.key === "Enter" && ordered[current]) {
      e.preventDefault();
      choose(ordered[current]);
    }
  }

  let index = -1;

  return (
    <Dialog.Root
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (!o) setQ("");
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/40 data-[state=open]:animate-[fade-in_150ms_ease-out]" />
        <Dialog.Content
          onKeyDown={onKeyDown}
          className="fixed top-[12vh] left-1/2 z-50 w-[min(36rem,calc(100vw-1.5rem))] -translate-x-1/2 overflow-hidden rounded-[14px] border border-rule bg-surface shadow-[var(--shadow-float)] data-[state=open]:animate-[pop-in_160ms_var(--ease-out)]"
        >
          <Dialog.Title className="sr-only">Search</Dialog.Title>
          <Dialog.Description className="sr-only">Type to find a page, form or document. Use the arrow keys and Enter.</Dialog.Description>
          <div className="flex items-center gap-3 border-b border-rule px-4">
            <Search className="size-5 shrink-0 text-ink-2" />
            <input
              autoFocus
              value={q}
              onChange={(e) => {
                setQ(e.target.value);
                setActive(0);
              }}
              placeholder="Search forms, documents and pages..."
              aria-label="Search"
              aria-controls="command-list"
              aria-activedescendant={ordered[current] ? `cmd-${ordered[current].id}` : undefined}
              className="h-14 min-w-0 flex-1 bg-transparent text-[15px] placeholder:text-ink-3 focus:outline-none"
            />
            <kbd className="hidden rounded border border-rule px-1.5 py-0.5 font-mono text-[11px] text-ink-3 sm:block">Esc</kbd>
          </div>

          <div ref={list} id="command-list" role="listbox" className="max-h-[50vh] overflow-y-auto p-2">
            {ordered.length === 0 && <p className="px-3 py-8 text-center text-[14px] text-ink-2">Nothing matches &ldquo;{q}&rdquo;.</p>}
            {groups.map((g) => {
              const inGroup = ordered.filter((i) => i.group === g);
              if (!inGroup.length) return null;
              return (
                <div key={g} role="group" aria-label={g} className="mb-1">
                  <p className="px-3 pt-2 pb-1 text-[12px] text-ink-3">{g}</p>
                  {inGroup.map((i) => {
                    index++;
                    const n = index;
                    const Icon = i.icon;
                    const on = n === current;
                    return (
                      <div
                        key={i.id}
                        id={`cmd-${i.id}`}
                        role="option"
                        aria-selected={on}
                        data-index={n}
                        onMouseMove={() => setActive(n)}
                        onClick={() => choose(i)}
                        className={cn("flex h-10 cursor-pointer items-center gap-3 rounded-[var(--radius-control)] px-3 text-[14px]", on && "bg-surface-2")}
                      >
                        <Icon className="size-4 shrink-0 text-ink-2" />
                        <span className="min-w-0 flex-1 truncate">{i.label}</span>
                        {i.hint && <span className="shrink-0 text-[12px] text-ink-3">{i.hint}</span>}
                        {on && <CornerDownLeft className="size-3.5 shrink-0 text-ink-3" />}
                      </div>
                    );
                  })}
                </div>
              );
            })}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
