"use client";

import Link from "next/link";
import { Menu as MenuIcon, Search } from "lucide-react";
import { Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from "@/components/ui/menu";
import { Tooltip } from "@/components/ui/misc";
import { openCommandMenu } from "@/components/command-menu";
import { BUILD, HOME, NAV, UPLOAD } from "@/lib/nav";

// For full-screen pages that hide the sidebar (the form editor): every page in one menu.
// onNavigate runs before leaving, so the editor can save first.
export function GoToMenu({ onNavigate }: { onNavigate?: () => void }) {
  return (
    <Menu>
      <Tooltip content="Go to">
        <MenuTrigger
          className="grid size-9 shrink-0 place-items-center rounded-[var(--radius-control)] hover:bg-ink/5"
          aria-label="Go to another page"
        >
          <MenuIcon className="size-[18px]" />
        </MenuTrigger>
      </Tooltip>
      <MenuContent align="start" className="min-w-52">
        {[HOME, ...NAV, UPLOAD, BUILD].map((n) => (
          <MenuItem key={n.href} asChild>
            <Link href={n.href} onClick={onNavigate}>
              <n.icon />
              {n.label}
            </Link>
          </MenuItem>
        ))}
        <MenuSeparator />
        <MenuItem onSelect={openCommandMenu}>
          <Search />
          Search
          <kbd className="ml-auto rounded border border-rule px-1.5 font-mono text-[10px] text-ink-2">Ctrl K</kbd>
        </MenuItem>
      </MenuContent>
    </Menu>
  );
}
