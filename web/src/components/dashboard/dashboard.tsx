"use client";

import { RotateCw } from "lucide-react";
import { API_URL } from "@/lib/api";
import { useDocuments, useForms } from "@/lib/queries";
import { useHydrated } from "@/lib/use-hydrated";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { PublishMeter, WeekChart } from "./stats";
import { ActivityWidget, HeroWidget, PipelineWidget, ReviewWidget, Widget } from "./widgets";

// Card grid. On wide screens (12 columns):
//   hero (8)            | activity (4, two rows)
//   week (4) | meter (4) |
//   waiting for you (8) | pipeline (4)
// Two columns on tablets, one on phones. Activity comes last in the DOM so the
// narrow layouts read hero, charts, queue, pipeline, activity; wide screens place
// every card by row and column.
const AREA = {
  hero: "md:col-span-2 xl:col-span-8 xl:col-start-1 xl:row-start-1",
  activity: "md:col-span-1 xl:col-span-4 xl:col-start-9 xl:row-span-2 xl:row-start-1",
  week: "xl:col-span-4 xl:col-start-1 xl:row-start-2",
  meter: "xl:col-span-4 xl:col-start-5 xl:row-start-2",
  review: "md:col-span-2 xl:col-span-8 xl:col-start-1 xl:row-start-3",
  pipeline: "md:col-span-1 xl:col-span-4 xl:col-start-9 xl:row-start-3",
};

const today = () => new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long" }).format(new Date());

export function Dashboard() {
  const docs = useDocuments();
  const forms = useForms();
  const hydrated = useHydrated();
  const loading = !hydrated || docs.isLoading || forms.isLoading;
  const failed = hydrated && (docs.isError || forms.isError);

  const d = docs.data ?? [];
  const f = forms.data ?? [];
  const published = f.filter((x) => x.status === "Published").length;
  const fields = f.reduce((n, x) => n + x.fieldCount, 0);

  return (
    <div className="min-h-full bg-surface-2 px-4 pt-6 pb-12 sm:px-6 lg:px-8 lg:pt-8 dark:bg-ground">
      <header className="mb-6 flex flex-wrap items-end justify-between gap-2">
        <h1 className="text-[28px] leading-tight font-medium tracking-[-0.03em]">Dashboard</h1>
        <p className="text-[13px] text-ink-2" suppressHydrationWarning>
          {hydrated ? today() : ""}
        </p>
      </header>

      {failed ? (
        <div className="rounded-[var(--radius-card)] border border-rule bg-surface p-6">
          <p className="font-medium">Can&apos;t reach the API at {API_URL}</p>
          <p className="mt-1 max-w-[60ch] text-[13px] text-ink-2">
            Start it with <code className="font-mono text-[12px]">docker compose up</code> from the project folder, then try again.
          </p>
          <Button
            variant="secondary"
            className="mt-4"
            onClick={() => {
              docs.refetch();
              forms.refetch();
            }}
          >
            <RotateCw />
            Try again
          </Button>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-12 xl:gap-5">
          {loading ? (
            <>
              <Skeleton className={cn(AREA.hero, "h-[240px]")} />
              <Skeleton className={cn(AREA.week, "h-[260px]")} />
              <Skeleton className={cn(AREA.meter, "h-[260px]")} />
              <Skeleton className={cn(AREA.review, "h-[280px]")} />
              <Skeleton className={cn(AREA.pipeline, "h-[280px]")} />
              <Skeleton className={cn(AREA.activity, "h-[300px] xl:h-auto")} />
            </>
          ) : (
            <>
              <div className={AREA.hero}>
                <HeroWidget fields={fields} forms={f.length} documents={d.length} />
              </div>
              <Widget title="This week" href="/documents" linkLabel="Open all documents" className={AREA.week}>
                <WeekChart docs={d} forms={f} />
              </Widget>
              <Widget title="Forms published" href="/forms" linkLabel="Open all forms" className={AREA.meter}>
                <PublishMeter published={published} total={f.length} />
              </Widget>
              <ReviewWidget docs={d} forms={f} className={AREA.review} />
              <PipelineWidget docs={d} forms={f} className={AREA.pipeline} />
              <ActivityWidget docs={d} forms={f} className={AREA.activity} />
            </>
          )}
        </div>
      )}
    </div>
  );
}

function Skeleton({ className }: { className?: string }) {
  return <div className={cn("skeleton rounded-[var(--radius-card)]", className)} />;
}
