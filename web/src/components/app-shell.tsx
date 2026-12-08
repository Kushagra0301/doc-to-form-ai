"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense, useState } from "react";
import { Dialog } from "radix-ui";
import { motion, useReducedMotion } from "framer-motion";
import { ThemeToggle } from "@/components/motion/theme-toggle";
import { openCommandMenu } from "@/components/command-menu";
import { LogIn, LogOut, Menu, Plus, Search, X } from "lucide-react";
import { authClient } from "@/lib/auth/client";
import { forgetToken } from "@/lib/api";
import { Menu as DropMenu, MenuContent, MenuItem, MenuLabel, MenuSeparator, MenuTrigger } from "@/components/ui/menu";
import { BUILD, HOME, NAV, UPLOAD } from "@/lib/nav";
import { cn } from "@/lib/utils";
import { useForms as useFormsQuery } from "@/lib/queries";
import { useHydrated } from "@/lib/use-hydrated";
import { useTheme } from "@/lib/theme";

// The app frame: a white sidebar on the left (a drawer on small screens), the page on the right.
export function AppShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-dvh">
      <a
        href="#main"
        className="fixed top-2 left-2 z-[60] -translate-y-20 rounded-[var(--radius-control)] bg-primary px-3 py-2 text-[13px] font-medium text-on-primary focus:translate-y-0"
      >
        Skip to content
      </a>
      <aside data-app-chrome className="sticky top-0 hidden h-dvh w-60 shrink-0 border-r border-rule bg-surface lg:block">
        <SidebarWithFallback />
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top bar for phones and tablets */}
        <header data-app-chrome className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b border-rule bg-surface/95 px-4 backdrop-blur-sm lg:hidden">
          <MobileNav />
          <Link href="/" className="text-[17px] font-semibold tracking-[-0.03em]">
            Doc-to-Form
          </Link>
          <SearchButton className="ml-auto" />
          <ThemeToggle />
        </header>

        <main id="main" tabIndex={-1} className="min-w-0 flex-1 focus:outline-none">{children}</main>
      </div>
    </div>
  );
}

// The phone menu button and the drawer it opens. The landing page uses it too, so the
// top bar looks and works the same on every page.
export function MobileNav() {
  const [open, setOpen] = useState(false);
  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Trigger className="-ml-2 grid size-9 place-items-center rounded-[var(--radius-control)] hover:bg-surface-2">
        <Menu className="size-5" />
        <span className="sr-only">Open menu</span>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-black/40 data-[state=open]:animate-[fade-in_150ms_ease-out]" />
        <Dialog.Content
          // Close the drawer when a link inside it is clicked.
          onClick={(e) => (e.target as HTMLElement).closest("a") && setOpen(false)}
          className="fixed inset-y-0 left-0 z-50 w-[min(18rem,85vw)] border-r border-rule bg-surface shadow-[var(--shadow-float)] data-[state=open]:animate-[slide-in_200ms_var(--ease-out)]">
          <Dialog.Title className="sr-only">Menu</Dialog.Title>
          <Dialog.Close className="absolute top-5 right-3 grid size-8 place-items-center rounded-[var(--radius-control)] text-ink-2 hover:bg-surface-2">
            <X className="size-4" />
            <span className="sr-only">Close menu</span>
          </Dialog.Close>
          <SidebarWithFallback />
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

export function SearchButton({ className }: { className?: string }) {
  return (
    <button
      type="button"
      onClick={openCommandMenu}
      className={cn("grid size-9 place-items-center rounded-[var(--radius-control)] hover:bg-surface-2", className)}
      aria-label="Search (Ctrl+K)"
    >
      <Search className="size-[18px]" />
    </button>
  );
}

// The sidebar reads the current path, which is only known at request time.
// With Cache Components that read must sit inside Suspense, or the route can't prerender.
function SidebarWithFallback() {
  return (
    <Suspense
      fallback={
        <div className="space-y-3 px-6 pt-8">
          <div className="skeleton h-6 w-32" />
          <div className="skeleton mt-8 h-8" />
          <div className="skeleton h-8" />
          <div className="skeleton h-8" />
        </div>
      }
    >
      <Sidebar />
    </Suspense>
  );
}

function Sidebar() {
  const pathname = usePathname();
  // Until hydration ends, render as if nothing has loaded, so server and client HTML match.
  const hydrated = useHydrated();
  const formsQuery = useFormsQuery();
  const drafts = hydrated ? formsQuery.data?.filter((f) => f.status === "Draft").length : undefined;

  // Upload and Build have their own buttons above, so they don't also light up Documents or Forms.
  const isActive = (href: string) =>
    href === "/" ? pathname === "/" : pathname.startsWith(href) && pathname !== UPLOAD.href && pathname !== BUILD.href;
  const nav = [HOME, ...NAV].map((n) => ({ ...n, active: isActive(n.href), count: n.href === "/forms" ? drafts : undefined }));

  return (
    <div className="flex h-full flex-col overflow-y-auto px-4 pt-7 pb-5">
      <Link href="/" className="mb-8 px-2 text-[19px] font-semibold tracking-[-0.03em]">
        Doc-to-Form
      </Link>

      <Link
        href={UPLOAD.href}
        aria-current={pathname === UPLOAD.href ? "page" : undefined}
        className="mb-3 flex h-10 items-center justify-center gap-2 rounded-[var(--radius-control)] bg-primary text-[14px] font-medium text-on-primary transition-colors hover:bg-primary-hover"
      >
        <Plus className="size-4" />
        Upload document
      </Link>

      <Link
        href={BUILD.href}
        aria-current={pathname === BUILD.href ? "page" : undefined}
        className="mb-3 flex h-10 items-center justify-center gap-2 rounded-[var(--radius-control)] border border-rule text-[14px] font-medium transition-colors hover:bg-surface-2 aria-[current=page]:bg-surface-2"
      >
        <BUILD.icon className="size-4" />
        {BUILD.label}
      </Link>

      <button
        type="button"
        onClick={openCommandMenu}
        className="mb-6 flex h-9 items-center gap-2.5 rounded-[var(--radius-control)] border border-rule px-2.5 text-[13px] text-ink-2 transition-colors hover:border-rule-strong hover:text-ink"
      >
        <Search className="size-4" />
        Search
        <kbd className="ml-auto rounded border border-rule px-1.5 font-mono text-[10px]">Ctrl K</kbd>
      </button>

      <nav className="flex flex-col gap-0.5">
        {nav.map(({ href, label, icon: Icon, active, count }) => (
          <NavRow key={href} href={href} icon={Icon} active={active} count={count} layoutGroup="main-nav">
            {label}
          </NavRow>
        ))}
      </nav>

      <div className="mt-auto space-y-1 pt-8">
        <ThemeRow />
        <AccountRow />
      </div>
    </div>
  );
}

function NavRow({
  href,
  icon: Icon,
  active,
  count,
  layoutGroup,
  children,
}: {
  // Rows sharing a layoutGroup get one highlight that slides between them.
  layoutGroup?: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
  active?: boolean;
  count?: number;
  children: React.ReactNode;
}) {
  const reduce = useReducedMotion();
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={cn(
        "relative flex h-9 items-center gap-2.5 rounded-[var(--radius-control)] px-2 text-[14px] transition-colors duration-150",
        active ? "font-medium text-ink" : "text-ink hover:bg-surface-2",
      )}
    >
      {active && layoutGroup && (
        <motion.span
          layoutId={layoutGroup}
          transition={reduce ? { duration: 0 } : { type: "spring", stiffness: 520, damping: 40 }}
          className="absolute inset-0 rounded-[var(--radius-control)] bg-surface-2"
        />
      )}
      {active && !layoutGroup && <span className="absolute inset-0 rounded-[var(--radius-control)] bg-surface-2" />}
      <Icon className="relative size-[18px] shrink-0 text-ink" />
      <span className="relative truncate">{children}</span>
      {!!count && (
        <span className="tabular relative ml-auto grid h-5 min-w-5 shrink-0 place-items-center rounded-full bg-surface-2 px-1.5 text-[11px] font-medium text-ink-2">
          {count}
        </span>
      )}
    </Link>
  );
}

function ThemeRow() {
  const { theme } = useTheme();
  return (
    <div className="flex h-11 items-center gap-2 rounded-[var(--radius-control)] px-1 text-[14px]">
      <ThemeToggle />
      <span>{theme === "dark" ? "Dark theme" : "Light theme"}</span>
    </div>
  );
}

// Who is signed in, and the way out.
function AccountRow() {
  const { data, isPending } = authClient.useSession();
  const hydrated = useHydrated();
  const pathname = usePathname();
  const user = data?.user;

  if (!hydrated || isPending) return <div className="skeleton h-11" />;
  if (!user)
    return (
      <Link
        href={`/auth/sign-in?next=${encodeURIComponent(pathname)}`}
        className="flex h-11 items-center gap-2 rounded-[var(--radius-control)] px-2 text-[14px] hover:bg-surface-2"
      >
        <LogIn className="size-[18px]" />
        Sign in
      </Link>
    );

  const signOut = async () => {
    forgetToken();
    await authClient.signOut().catch(() => {});
    // A full page load on purpose: it drops every cached query and token from the old session.
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination
    window.location.assign("/");
  };

  return (
    <DropMenu>
      <MenuTrigger className="flex h-11 w-full items-center gap-2.5 rounded-[var(--radius-control)] px-1 text-left hover:bg-surface-2">
        <span className="grid size-8 shrink-0 place-items-center rounded-full bg-surface-2 text-[13px] font-medium uppercase">
          {(user.name || user.email).slice(0, 1)}
        </span>
        <span className="min-w-0">
          <span className="block truncate text-[13px] font-medium">{user.name || user.email}</span>
          <span className="block truncate text-[12px] text-ink-2">{user.email}</span>
        </span>
      </MenuTrigger>
      <MenuContent align="start" side="top" className="w-56">
        <MenuLabel className="truncate">{user.email}</MenuLabel>
        <MenuSeparator />
        <MenuItem onSelect={signOut}>
          <LogOut />
          Sign out
        </MenuItem>
      </MenuContent>
    </DropMenu>
  );
}
