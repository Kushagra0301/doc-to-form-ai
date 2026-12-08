import { FilePlus2, Files, House, LayoutDashboard, ListChecks, SquarePlus } from "lucide-react";

// Every page you can open from the menus. The sidebar, the search menu (Ctrl K),
// the landing page and the form editor's "Go to" menu all read this list.
export const NAV = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { href: "/documents", label: "Documents", icon: Files },
  { href: "/forms", label: "Forms", icon: ListChecks },
] as const;

export const HOME = { href: "/", label: "Home", icon: House } as const;
export const UPLOAD = {
  href: "/documents/new",
  label: "Upload document",
  icon: FilePlus2,
} as const;
// A form built by hand, without a document, in the same editor used to review AI drafts.
export const BUILD = {
  href: "/forms/new",
  label: "Build a form",
  icon: SquarePlus,
} as const;
