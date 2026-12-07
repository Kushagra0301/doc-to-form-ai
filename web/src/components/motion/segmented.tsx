"use client";

import { useId } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { cn } from "@/lib/utils";

// Tabs with a pill that slides to the selected option (React Bits / Originkit "Tabs & Selectors").
export function Segmented<T extends string>({
  value,
  onChange,
  options,
  className,
  stretch,
  label,
}: {
  value: T;
  onChange: (v: T) => void;
  options: { value: T; label: React.ReactNode }[];
  className?: string;
  stretch?: boolean;
  label: string;
}) {
  const id = useId();
  const reduce = useReducedMotion();
  return (
    <div role="tablist" aria-label={label} className={cn("inline-flex rounded-[var(--radius-control)] bg-surface-2 p-1", stretch && "flex w-full", className)}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            role="tab"
            aria-selected={on}
            onClick={() => onChange(o.value)}
            className={cn(
              "relative flex h-8 items-center justify-center gap-1.5 rounded-[6px] px-3 text-[13px] transition-colors [&_svg]:size-4",
              stretch && "flex-1",
              on ? "font-medium text-ink" : "text-ink-2 hover:text-ink",
            )}
          >
            {on && (
              <motion.span
                layoutId={`seg-${id}`}
                transition={reduce ? { duration: 0 } : { type: "spring", stiffness: 500, damping: 38 }}
                className="absolute inset-0 rounded-[6px] bg-surface shadow-[0_1px_2px_rgb(0_0_0/0.08)]"
              />
            )}
            <span className="relative flex items-center gap-1.5">{o.label}</span>
          </button>
        );
      })}
    </div>
  );
}
