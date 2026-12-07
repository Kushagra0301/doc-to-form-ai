"use client";

import { useId } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { useTheme } from "@/lib/theme";
import { cn } from "@/lib/utils";

/**
 * Theme toggle: the sun's rays fold away while a crescent cuts in to make a moon.
 * Adapted from Skiper UI's ThemeToggleButton2 (Skiper 4), by @gurvinder-singh02, https://gxuri.me,
 * itself inspired by https://toggles.dev/ (Alfie Jones). Attribution to Skiper UI is required
 * by its free licence. Changes here: wired to the app theme, unique clip-path id per instance,
 * accessible name and pressed state, theme colours, reduced-motion support.
 */
export function ThemeToggle({ className }: { className?: string }) {
  const { theme, toggle } = useTheme();
  const isDark = theme === "dark";
  const clipId = `theme-clip-${useId().replace(/:/g, "")}`;
  const reduce = useReducedMotion();
  const t = { ease: "easeInOut" as const, duration: reduce ? 0 : 0.35 };

  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={isDark ? "Switch to light theme" : "Switch to dark theme"}
      aria-pressed={isDark}
      className={cn(
        "grid size-9 place-items-center rounded-full p-2 text-ink transition-[background-color,transform] duration-200 hover:bg-surface-2 active:scale-95",
        className,
      )}
    >
      <svg xmlns="http://www.w3.org/2000/svg" aria-hidden="true" fill="currentColor" strokeLinecap="round" viewBox="0 0 32 32" className="size-full">
        <clipPath id={clipId}>
          <motion.path animate={{ y: isDark ? 10 : 0, x: isDark ? -12 : 0 }} transition={t} d="M0-5h30a1 1 0 0 0 9 13v24H0Z" />
        </clipPath>
        <g clipPath={`url(#${clipId})`}>
          <motion.circle animate={{ r: isDark ? 10 : 8 }} transition={t} cx="16" cy="16" />
          <motion.g
            animate={{ rotate: isDark ? -100 : 0, scale: isDark ? 0.5 : 1, opacity: isDark ? 0 : 1 }}
            transition={t}
            stroke="currentColor"
            strokeWidth="1.5"
            style={{ originX: "16px", originY: "16px" }}
          >
            <path d="M16 5.5v-4" />
            <path d="M16 30.5v-4" />
            <path d="M1.5 16h4" />
            <path d="M26.5 16h4" />
            <path d="m23.4 8.6 2.8-2.8" />
            <path d="m5.7 26.3 2.9-2.9" />
            <path d="m5.8 5.8 2.8 2.8" />
            <path d="m23.4 23.4 2.9 2.9" />
          </motion.g>
        </g>
      </svg>
    </button>
  );
}
