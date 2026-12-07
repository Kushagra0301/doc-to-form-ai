"use client";

import { memo } from "react";
import type { DocumentBlock } from "@/lib/form-schema";
import { cn } from "@/lib/utils";

// Renders extracted blocks like a printed page. Each block carries data-block-id so the editor
// can scroll to it and mark it with the highlighter (the "highlighter thread").
export const DocumentBlocks = memo(function DocumentBlocks({
  blocks,
  highlighted,
  linkedCount,
  onBlockClick,
  showIds,
}: {
  blocks: DocumentBlock[];
  highlighted?: Set<string>;
  // How many form fields came from each block, shown as a small count in the margin.
  linkedCount?: Map<string, number>;
  onBlockClick?: (id: string) => void;
  showIds?: boolean;
}) {
  return (
    <div className="space-y-3 text-[13px] leading-relaxed text-ink">
      {blocks.map((b) => {
        const lit = highlighted?.has(b.id);
        const count = linkedCount?.get(b.id) ?? 0;
        const clickable = !!onBlockClick && count > 0;
        return (
          <div
            key={b.id}
            data-block-id={b.id}
            onClick={clickable ? () => onBlockClick(b.id) : undefined}
            className={cn(
              "group relative -mx-2 scroll-mt-6 rounded-[6px] px-2 py-1 transition-colors duration-150",
              lit && "source-highlight",
              clickable && "cursor-pointer hover:bg-surface-2",
            )}
          >
            {(showIds || count > 0) && (
              <span
                className={cn(
                  "absolute top-1 -left-9 hidden w-7 text-right font-mono text-[10px] text-ink-3 sm:block",
                  !showIds && "opacity-0 group-hover:opacity-100",
                )}
                title={count ? `${count} field${count === 1 ? "" : "s"} came from this block` : undefined}
              >
                {b.id}
              </span>
            )}
            <Block block={b} />
            {count > 0 && (
              <span className="absolute top-1 -right-1 hidden rounded-full bg-surface-2 px-1.5 text-[10px] font-medium text-ink-2 group-hover:inline">
                {count} field{count === 1 ? "" : "s"}
              </span>
            )}
          </div>
        );
      })}
    </div>
  );
});

function Block({ block: b }: { block: DocumentBlock }) {
  if (b.kind === "heading")
    return <p className={cn("pt-2 font-semibold tracking-[-0.01em]", b.level <= 1 ? "text-[15px]" : "text-[14px]")}>{b.text}</p>;
  if (b.kind === "list_item") return <p className="pl-4 before:-ml-3 before:mr-2 before:content-['•']">{b.text}</p>;
  if (b.kind === "table" && b.rows?.length)
    return (
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-[12px]">
          <tbody>
            {b.rows.map((row, r) => (
              <tr key={r} className={r === 0 ? "bg-surface-2 font-medium" : undefined}>
                {row.map((cell, c) => (
                  <td key={c} className="border border-rule px-2 py-1 align-top whitespace-pre-line">
                    {cell}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  return <p className="whitespace-pre-line">{b.text}</p>;
}
