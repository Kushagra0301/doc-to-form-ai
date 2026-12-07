import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { cn } from "@/lib/utils";

// The top of every inner page: the same olive band as the dashboard, with a title and actions.
export function PageHeader({
  title,
  description,
  back,
  actions,
  children,
  className,
}: {
  title: React.ReactNode;
  description?: React.ReactNode;
  back?: { href: string; label: string };
  actions?: React.ReactNode;
  children?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("bg-band px-4 pt-6 pb-7 sm:px-6 lg:px-9 lg:pt-8", className)}>
      {back && (
        <Link
          href={back.href}
          className="mb-4 inline-flex h-7 items-center gap-1.5 rounded-md pr-2 text-[13px] text-ink-2 hover:text-ink"
        >
          <ArrowLeft className="size-4" />
          {back.label}
        </Link>
      )}
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
        <div className="min-w-0">
          <h1 className="text-[26px] leading-tight font-medium tracking-[-0.03em] [overflow-wrap:anywhere] sm:text-[30px]">
            {title}
          </h1>
          {description && <p className="mt-2 max-w-[70ch] text-[14px] text-ink-2">{description}</p>}
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </div>
      {children}
    </div>
  );
}
