"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { FilePlus2, FileText, LayoutGrid, ListChecks } from "lucide-react";
import { cn } from "@/lib/utils";

const NAV = [
  { href: "/", label: "Home", icon: LayoutGrid, match: (p: string) => p === "/" },
  { href: "/documents/new", label: "Upload document", icon: FilePlus2, match: (p: string) => p.startsWith("/documents") },
  { href: "/forms", label: "Forms", icon: ListChecks, match: (p: string) => p.startsWith("/forms") },
];

// The app frame: a deep ink sidebar on the left, the page on the right.
export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();

  return (
    <div className="flex min-h-dvh">
      <aside className="sticky top-0 hidden h-dvh w-56 shrink-0 flex-col bg-shell px-3 py-4 md:flex">
        <Link href="/" className="mb-6 flex items-center gap-2 px-2 text-shell-ink-strong">
          <span className="grid size-7 place-items-center rounded-md bg-primary">
            <FileText className="size-4" />
          </span>
          <span className="text-[15px] font-semibold tracking-[-0.02em]">Doc-to-Form</span>
        </Link>

        <nav className="flex flex-col gap-0.5">
          {NAV.map(({ href, label, icon: Icon, match }) => {
            const active = match(pathname);
            return (
              <Link
                key={href}
                href={href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex h-9 items-center gap-2.5 rounded-md px-2.5 text-[13px] font-medium transition-colors duration-150",
                  active ? "bg-shell-hover text-shell-ink-strong" : "text-shell-ink hover:bg-shell-hover hover:text-shell-ink-strong",
                )}
              >
                <Icon className="size-4" />
                {label}
              </Link>
            );
          })}
        </nav>

        <p className="mt-auto px-2 text-xs leading-relaxed text-shell-ink/70">
          Upload a Word or PDF document. AI suggests a form, you review it, then publish.
        </p>
      </aside>

      {/* Mobile top bar */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-12 items-center gap-4 bg-shell px-4 md:hidden">
          <Link href="/" className="text-sm font-semibold text-shell-ink-strong">
            Doc-to-Form
          </Link>
          <nav className="ml-auto flex gap-3">
            {NAV.slice(1).map(({ href, label }) => (
              <Link key={href} href={href} className="text-[13px] text-shell-ink hover:text-shell-ink-strong">
                {label}
              </Link>
            ))}
          </nav>
        </header>
        <main className="min-w-0 flex-1">{children}</main>
      </div>
    </div>
  );
}
