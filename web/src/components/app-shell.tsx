"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { Dialog } from "radix-ui";
import {
  FilePlus2,
  Files,
  FileText,
  LayoutDashboard,
  ListChecks,
  Menu,
  Moon,
  Plus,
  Sun,
  X,
} from "lucide-react";
import { cn, formatBytes } from "@/lib/utils";
import { useDocuments, useForms as useFormsQuery } from "@/lib/queries";
import { useHydrated } from "@/lib/use-hydrated";
import { useTheme } from "@/lib/theme";
import { Tooltip } from "@/components/ui/misc";
import type { DocumentSummary } from "@/lib/form-schema";

// The app frame: a white sidebar on the left (a drawer on small screens), the page on the right.
export function AppShell({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();

  // Close the drawer after navigating: when the path changes, reset during render (no effect needed).
  const [lastPath, setLastPath] = useState(pathname);
  if (lastPath !== pathname) {
    setLastPath(pathname);
    setOpen(false);
  }

  return (
    <div className="flex min-h-dvh">
      <aside className="sticky top-0 hidden h-dvh w-60 shrink-0 border-r border-rule bg-surface lg:block">
        <Sidebar />
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top bar for phones and tablets */}
        <header className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b border-rule bg-surface/95 px-4 backdrop-blur-sm lg:hidden">
          <Dialog.Root open={open} onOpenChange={setOpen}>
            <Dialog.Trigger className="-ml-2 grid size-9 place-items-center rounded-[var(--radius-control)] hover:bg-surface-2">
              <Menu className="size-5" />
              <span className="sr-only">Open menu</span>
            </Dialog.Trigger>
            <Dialog.Portal>
              <Dialog.Overlay className="fixed inset-0 z-40 bg-black/40 data-[state=open]:animate-[fade-in_150ms_ease-out]" />
              <Dialog.Content className="fixed inset-y-0 left-0 z-50 w-[min(18rem,85vw)] border-r border-rule bg-surface shadow-[var(--shadow-float)] data-[state=open]:animate-[slide-in_200ms_var(--ease-out)]">
                <Dialog.Title className="sr-only">Menu</Dialog.Title>
                <Dialog.Close className="absolute top-5 right-3 grid size-8 place-items-center rounded-[var(--radius-control)] text-ink-2 hover:bg-surface-2">
                  <X className="size-4" />
                  <span className="sr-only">Close menu</span>
                </Dialog.Close>
                <Sidebar />
              </Dialog.Content>
            </Dialog.Portal>
          </Dialog.Root>
          <Link href="/" className="text-[17px] font-semibold tracking-[-0.03em]">
            Doc-to-Form
          </Link>
          <ThemeButton className="ml-auto" />
        </header>

        <main className="min-w-0 flex-1">{children}</main>
      </div>
    </div>
  );
}

function Sidebar() {
  const pathname = usePathname();
  // Until hydration ends, render as if nothing has loaded, so server and client HTML match.
  const hydrated = useHydrated();
  const formsQuery = useFormsQuery();
  const docsQuery = useDocuments();
  const forms = hydrated ? formsQuery : { data: undefined, isLoading: true };
  const docs = hydrated ? docsQuery : { data: undefined, isLoading: true };

  const drafts = forms.data?.filter((f) => f.status === "Draft").length;
  const nav = [
    { href: "/", label: "Dashboard", icon: LayoutDashboard, active: pathname === "/" },
    { href: "/documents/new", label: "Upload document", icon: FilePlus2, active: pathname === "/documents/new" },
    {
      href: "/documents",
      label: "Documents",
      icon: Files,
      active: pathname.startsWith("/documents") && pathname !== "/documents/new",
      count: docs.data?.length,
    },
    { href: "/forms", label: "Forms", icon: ListChecks, active: pathname.startsWith("/forms"), count: drafts },
  ];

  const recentForms = [...(forms.data ?? [])].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, 4);
  const recentDocs = [...(docs.data ?? [])].sort((a, b) => b.uploadedAt.localeCompare(a.uploadedAt)).slice(0, 4);

  return (
    <div className="flex h-full flex-col overflow-y-auto px-4 pt-7 pb-5">
      <Link href="/" className="mb-9 px-2 text-[19px] font-semibold tracking-[-0.03em]">
        Doc-to-Form
      </Link>

      <nav className="flex flex-col gap-0.5">
        {nav.map(({ href, label, icon: Icon, active, count }) => (
          <NavRow key={href} href={href} icon={Icon} active={active} count={count}>
            {label}
          </NavRow>
        ))}
      </nav>

      <Group title="Recent forms">
        {forms.isLoading && <RowSkeletons />}
        {forms.data && recentForms.length === 0 && <p className="px-2 text-[13px] text-ink-3">No forms yet</p>}
        {recentForms.map((f) => (
          <NavRow
            key={f.id}
            href={f.status === "Draft" ? `/forms/${f.id}/edit` : `/forms/${f.id}`}
            icon={FileText}
            active={pathname.startsWith(`/forms/${f.id}`)}
            count={f.fieldCount}
          >
            {f.title}
          </NavRow>
        ))}
      </Group>

      <Group
        title="Recent documents"
        action={
          <Tooltip content="Upload document">
            <Link
              href="/documents/new"
              className="grid size-6 place-items-center rounded-md text-ink hover:bg-surface-2"
              aria-label="Upload document"
            >
              <Plus className="size-4" />
            </Link>
          </Tooltip>
        }
      >
        {docs.isLoading && <RowSkeletons />}
        {docs.data && recentDocs.length === 0 && <p className="px-2 text-[13px] text-ink-3">No documents yet</p>}
        <div className="flex flex-col gap-1">
          {recentDocs.map((d) => (
            <DocRow key={d.id} doc={d} active={pathname === `/documents/${d.id}`} />
          ))}
        </div>
      </Group>

      <div className="mt-auto pt-8">
        <ThemeRow />
      </div>
    </div>
  );
}

function NavRow({
  href,
  icon: Icon,
  active,
  count,
  children,
}: {
  href: string;
  icon: React.ComponentType<{ className?: string }>;
  active?: boolean;
  count?: number;
  children: React.ReactNode;
}) {
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={cn(
        "flex h-9 items-center gap-2.5 rounded-[var(--radius-control)] px-2 text-[14px] transition-colors duration-150",
        active ? "bg-surface-2 font-medium text-ink" : "text-ink hover:bg-surface-2",
      )}
    >
      <Icon className="size-[18px] shrink-0 text-ink" />
      <span className="truncate">{children}</span>
      {!!count && (
        <span className="tabular ml-auto grid h-5 min-w-5 shrink-0 place-items-center rounded-full bg-surface-2 px-1.5 text-[11px] font-medium text-ink-2">
          {count}
        </span>
      )}
    </Link>
  );
}

function Group({ title, action, children }: { title: string; action?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="mt-9">
      <div className="mb-2 flex h-6 items-center justify-between px-2">
        <h2 className="text-[13px] font-normal tracking-normal text-ink-3">{title}</h2>
        {action}
      </div>
      <div className="flex flex-col gap-0.5">{children}</div>
    </section>
  );
}

// A document row with a round file badge, like an avatar, and a status dot.
function DocRow({ doc, active }: { doc: DocumentSummary; active: boolean }) {
  const isPdf = doc.contentType.includes("pdf");
  const dot =
    doc.status === "Analyzed" ? "bg-online" : doc.status === "Failed" ? "bg-danger" : doc.status === "Analyzing" ? "bg-warning" : null;
  return (
    <Link
      href={`/documents/${doc.id}`}
      className={cn("flex items-center gap-2.5 rounded-[var(--radius-control)] px-2 py-1.5 hover:bg-surface-2", active && "bg-surface-2")}
    >
      <span className="relative shrink-0">
        <span
          className={cn(
            "grid size-8 place-items-center rounded-full text-[9px] font-semibold tracking-wide",
            isPdf ? "bg-danger-tint text-danger" : "bg-surface-2 text-ink",
          )}
        >
          {isPdf ? "PDF" : "DOC"}
        </span>
        {dot && <span className={cn("absolute right-0 bottom-0 size-2.5 rounded-full ring-2 ring-surface", dot)} />}
      </span>
      <span className="min-w-0 leading-tight">
        <span className="block truncate text-[14px] text-ink">{doc.fileName.replace(/\.(docx|pdf)$/i, "")}</span>
        <span className="block truncate text-[11px] text-ink-3">
          {doc.blockCount} blocks · {formatBytes(doc.sizeBytes)}
        </span>
      </span>
    </Link>
  );
}

function RowSkeletons() {
  return (
    <>
      <div className="skeleton mx-2 my-2 h-4 w-32" />
      <div className="skeleton mx-2 my-2 h-4 w-24" />
    </>
  );
}

function ThemeRow() {
  const { theme, toggle } = useTheme();
  const dark = theme === "dark";
  return (
    <button
      type="button"
      onClick={toggle}
      className="flex h-10 w-full items-center gap-2.5 rounded-[var(--radius-control)] px-2 text-[14px] text-ink hover:bg-surface-2"
    >
      <span className="grid size-8 place-items-center rounded-full bg-surface-2">
        {dark ? <Moon className="size-4" /> : <Sun className="size-4" />}
      </span>
      {dark ? "Dark theme" : "Light theme"}
      <span className="ml-auto text-[12px] text-ink-3">Switch</span>
    </button>
  );
}

function ThemeButton({ className }: { className?: string }) {
  const { theme, toggle } = useTheme();
  return (
    <button
      type="button"
      onClick={toggle}
      className={cn("grid size-9 place-items-center rounded-[var(--radius-control)] hover:bg-surface-2", className)}
      aria-label={theme === "dark" ? "Switch to light theme" : "Switch to dark theme"}
    >
      {theme === "dark" ? <Sun className="size-[18px]" /> : <Moon className="size-[18px]" />}
    </button>
  );
}
