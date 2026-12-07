"use client";

import { useRef, useState } from "react";
import SignatureCanvas from "react-signature-canvas";
import { Eraser, Keyboard, PenLine } from "lucide-react";
import { Input } from "@/components/ui/inputs";
import { cn } from "@/lib/utils";

// A signature can be drawn or typed. Typing is the non-drag alternative WCAG 2.5.7 asks for.
// Drawn signatures are stored as a PNG data URL; typed ones as "typed:<name>".
export function SignatureField({
  id,
  value,
  onChange,
  onBlur,
  invalid,
  describedBy,
}: {
  id: string;
  value: string;
  onChange: (v: string) => void;
  onBlur: () => void;
  invalid?: boolean;
  describedBy?: string;
}) {
  const pad = useRef<SignatureCanvas>(null);
  const [mode, setMode] = useState<"draw" | "type">(value.startsWith("typed:") ? "type" : "draw");

  return (
    <div>
      <div className="mb-2 inline-flex rounded-[var(--radius-control)] border border-rule p-0.5 text-[13px]">
        {(
          [
            ["draw", "Draw", PenLine],
            ["type", "Type", Keyboard],
          ] as const
        ).map(([m, label, Icon]) => (
          <button
            key={m}
            type="button"
            aria-pressed={mode === m}
            onClick={() => {
              setMode(m);
              onChange("");
              pad.current?.clear();
            }}
            className={cn("flex h-8 items-center gap-1.5 rounded-[6px] px-3", mode === m ? "bg-surface-2 font-medium" : "text-ink-2 hover:text-ink")}
          >
            <Icon className="size-4" />
            {label}
          </button>
        ))}
      </div>

      {mode === "type" ? (
        <Input
          id={id}
          value={value.replace(/^typed:/, "")}
          onChange={(e) => onChange(e.target.value ? `typed:${e.target.value}` : "")}
          onBlur={onBlur}
          placeholder="Type your full name"
          aria-invalid={invalid}
          aria-describedby={describedBy}
          className="h-12 text-[20px] italic"
        />
      ) : (
        <div className={cn("relative overflow-hidden rounded-[var(--radius-control)] border bg-white", invalid ? "border-danger" : "border-rule")}>
          <SignatureCanvas
            ref={pad}
            penColor="#161616"
            canvasProps={{
              id,
              className: "block h-40 w-full touch-none",
              "aria-label": "Signature pad. Draw with a mouse, pen or finger, or switch to Type.",
              "aria-describedby": describedBy,
            }}
            onEnd={() => {
              onChange(pad.current && !pad.current.isEmpty() ? pad.current.toDataURL("image/png") : "");
              onBlur();
            }}
          />
          <span className="pointer-events-none absolute inset-x-6 bottom-8 border-b border-dashed border-[#c4c4bd]" />
          <button
            type="button"
            onClick={() => {
              pad.current?.clear();
              onChange("");
            }}
            className="absolute top-2 right-2 flex h-8 items-center gap-1.5 rounded-[6px] bg-white/90 px-2 text-[12px] text-[#565656] hover:text-black"
          >
            <Eraser className="size-4" />
            Clear
          </button>
        </div>
      )}
    </div>
  );
}
