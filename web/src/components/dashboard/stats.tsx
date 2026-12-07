"use client";

import Link from "next/link";
import { ArrowRight } from "lucide-react";
import type { DocumentSummary, FormSummary } from "@/lib/form-schema";
import { cn } from "@/lib/utils";
import { motion, useReducedMotion } from "framer-motion";
import { RollingNumber } from "@/components/motion/rolling-number";

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

// Monday 00:00 of the current week, in local time.
function weekStart() {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return d;
}

function dayIndex(iso: string, start: Date) {
  const i = Math.floor((new Date(iso).getTime() - start.getTime()) / 86_400_000);
  return i >= 0 && i < 7 ? i : -1;
}

// Rounds the axis top up to an even number so the middle tick is a whole number.
function niceMax(n: number) {
  return Math.max(2, Math.ceil(n / 2) * 2);
}

// "This week" chart: for each day, documents uploaded (hatched) and forms saved (solid).
export function WeekChart({ docs, forms }: { docs: DocumentSummary[]; forms: FormSummary[] }) {
  const start = weekStart();
  const uploaded = Array(7).fill(0) as number[];
  const saved = Array(7).fill(0) as number[];
  for (const d of docs) {
    const i = dayIndex(d.uploadedAt, start);
    if (i >= 0) uploaded[i]++;
  }
  for (const f of forms) {
    const i = dayIndex(f.updatedAt, start);
    if (i >= 0) saved[i]++;
  }
  const max = niceMax(Math.max(...uploaded, ...saved));
  const pct = (n: number) => `${(n / max) * 100}%`;

  return (
    <figure className="min-w-0">
      <figcaption className="mb-3 flex flex-wrap items-baseline gap-x-4 gap-y-1">
        <span className="text-[15px] font-medium">This week</span>
        <span className="flex items-center gap-3 text-[11px] text-ink-2">
          <span className="flex items-center gap-1.5">
            <span className="hatch inline-block size-2.5 rounded-[2px]" /> Uploaded
          </span>
          <span className="flex items-center gap-1.5">
            <span className="inline-block size-2.5 rounded-[2px] bg-primary" /> Forms saved
          </span>
        </span>
      </figcaption>
      <div className="grid grid-cols-[auto_1fr] gap-x-3">
        <div className="tabular flex h-[76px] flex-col justify-between text-right text-[10px] leading-none text-ink">
          <span>{max}</span>
          <span>{max / 2}</span>
          <span>0</span>
        </div>
        <div className="flex h-[76px] items-end justify-between gap-1.5 sm:gap-2.5">
          {DAYS.map((day, i) => (
            <div key={day} className="flex h-full flex-1 items-end justify-center gap-[3px]">
              <span
                className="hatch w-full max-w-[14px] rounded-t-[2px] transition-[height] duration-500 ease-[var(--ease-out)]"
                style={{ height: uploaded[i] ? pct(uploaded[i]) : 3 }}
                title={`${day}: ${uploaded[i]} uploaded`}
              />
              <span
                className={cn(
                  "w-full max-w-[14px] rounded-t-[2px] transition-[height] duration-500 ease-[var(--ease-out)]",
                  saved[i] ? "bg-primary" : "bg-rule",
                )}
                style={{ height: saved[i] ? pct(saved[i]) : 3 }}
                title={`${day}: ${saved[i]} forms saved`}
              />
            </div>
          ))}
        </div>
        <span />
        <div className="mt-2 flex justify-between gap-1.5 sm:gap-2.5">
          {DAYS.map((d) => (
            <span key={d} className="flex-1 text-center text-[10px] font-medium text-ink">
              {d}
            </span>
          ))}
        </div>
      </div>
    </figure>
  );
}

// Semicircle of ticks; the first `value`% of them are dark.
// Share of forms published, as a row of segments: solid for published,
// hatched for drafts, the same pairing as the week chart.
export function PublishMeter({ published, total }: { published: number; total: number }) {
  const reduce = useReducedMotion();
  const segments = 24;
  const pct = total ? Math.round((published / total) * 100) : 0;
  const filled = total ? Math.round((published / total) * segments) : 0;
  const drafts = total - published;
  return (
    <figure className="min-w-0">
      <div className="flex items-baseline justify-between gap-3">
        <figcaption className="text-[13px] font-medium">Forms published</figcaption>
        <span className="text-[12px] text-ink-2 tabular">
          {published} of {total}
        </span>
      </div>
      <div className="mt-3 text-[40px] leading-none font-medium tracking-[-0.03em]">
        <RollingNumber value={pct} format={(n) => `${n}%`} />
      </div>
      <div
        role="meter"
        aria-label="Forms published"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={pct}
        aria-valuetext={`${published} of ${total} forms published`}
        className="mt-4 flex h-9 gap-[3px]"
      >
        {Array.from({ length: segments }, (_, i) => (
          <motion.span
            key={i}
            className={cn("flex-1 rounded-[3px]", i < filled ? "bg-ink" : "hatch")}
            initial={reduce ? false : { scaleY: 0.25, opacity: 0 }}
            animate={{ scaleY: 1, opacity: 1 }}
            transition={{ duration: 0.4, delay: reduce ? 0 : i * 0.02, ease: [0.16, 1, 0.3, 1] }}
            style={{ originY: 1 }}
          />
        ))}
      </div>
      <div className="mt-3 flex gap-4 text-[12px] text-ink-2">
        <span className="flex items-center gap-1.5">
          <span className="size-2.5 rounded-[2px] bg-ink" aria-hidden />
          Published {published}
        </span>
        <span className="flex items-center gap-1.5">
          <span className="hatch size-2.5 rounded-[2px]" aria-hidden />
          Drafts {drafts}
        </span>
      </div>
    </figure>
  );
}

export function BigNumber({ value, label, href }: { value: number; label: React.ReactNode; href: string }) {
  return (
    <div className="flex min-w-0 flex-col justify-between gap-6">
      <div className="tabular text-[30px] leading-none font-medium tracking-[-0.03em] sm:text-[34px]">
        <RollingNumber value={value} />
      </div>
      <Link href={href} className="group flex items-end justify-between gap-3 text-[12px] leading-snug text-ink-2 hover:text-ink">
        <span>{label}</span>
        <ArrowRight className="size-5 shrink-0 text-ink transition-transform duration-150 group-hover:translate-x-0.5" />
      </Link>
    </div>
  );
}
