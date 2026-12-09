"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { CircleAlert, FileUp, RotateCw } from "lucide-react";
import { api, ApiError } from "@/lib/api";
import { keys } from "@/lib/queries";
import { cn, formatBytes } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/page-header";

const MAX_BYTES = 20 * 1024 * 1024; // must match the API's 20 MB limit
const ACCEPT = ".docx,.pdf";

type State =
  | { kind: "idle" }
  | { kind: "uploading"; file: File; percent: number }
  | { kind: "error"; file?: File; message: string };

// Checks the file before sending it, so the user learns about a wrong type or size right away.
function check(file: File): string | null {
  const name = file.name.toLowerCase();
  if (name.endsWith(".doc")) return "Old .doc files aren't supported. Save it as .docx in Word and upload that.";
  if (!name.endsWith(".docx") && !name.endsWith(".pdf")) return "Only Word (.docx) and PDF files can be analysed.";
  if (file.size === 0) return "This file is empty.";
  if (file.size > MAX_BYTES) return `Files must be under 20 MB. This one is ${formatBytes(file.size)}.`;
  return null;
}

export function UploadDocument() {
  const router = useRouter();
  const qc = useQueryClient();
  const input = useRef<HTMLInputElement>(null);
  const [state, setState] = useState<State>({ kind: "idle" });
  const [dragging, setDragging] = useState(false);

  async function upload(file: File) {
    const problem = check(file);
    if (problem) return setState({ kind: "error", file, message: problem });

    setState({ kind: "uploading", file, percent: 0 });
    try {
      const doc = await api.uploadDocument(file, (percent) => setState({ kind: "uploading", file, percent }));
      qc.invalidateQueries({ queryKey: keys.documents });
      router.push(`/documents/${doc.id}`);
    } catch (e) {
      const message = e instanceof ApiError ? (e.detail ?? e.title) : "The upload failed. Try again.";
      setState({ kind: "error", file, message });
    }
  }

  const busy = state.kind === "uploading";

  return (
    <div>
      <PageHeader
        back={{ href: "/dashboard", label: "Dashboard" }}
        title="Upload document"
        description="Add a Word or PDF document, such as a protocol, questionnaire or report template. You'll see it before anything is analysed."
      />

      <div className="mx-auto max-w-3xl px-4 py-8 sm:px-6 lg:py-12">
        <div
          onDragOver={(e) => {
            e.preventDefault();
            if (!busy) setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            const file = e.dataTransfer.files[0];
            if (file && !busy) upload(file);
          }}
          className={cn(
            "flex flex-col items-center rounded-[var(--radius-panel)] border-2 border-dashed px-6 py-14 text-center transition-colors duration-150 sm:py-20",
            dragging ? "border-ink bg-band" : "border-rule-strong",
            state.kind === "error" && "border-danger/60",
          )}
        >
          <span className="grid size-14 place-items-center rounded-full bg-surface-2">
            <FileUp className="size-6" />
          </span>

          {busy ? (
            <div className="mt-6 w-full max-w-sm">
              <p className="truncate font-medium">{state.file.name}</p>
              <div
                role="progressbar"
                aria-label="Upload progress"
                aria-valuenow={state.percent}
                aria-valuemin={0}
                aria-valuemax={100}
                className="mt-4 h-2 overflow-hidden rounded-full bg-surface-2"
              >
                <div
                  className="h-full rounded-full bg-primary transition-[width] duration-200 ease-out"
                  style={{ width: `${state.percent}%` }}
                />
              </div>
              <p className="tabular mt-2 text-[13px] text-ink-2" aria-live="polite">
                {state.percent < 100 ? `Uploading, ${state.percent}%` : "Reading the document... A scanned PDF takes up to a minute."}
              </p>
            </div>
          ) : (
            <>
              <p className="mt-5 text-[17px] font-medium">Drag a file here</p>
              <p className="mt-1 text-[14px] text-ink-2">or choose one from your computer</p>
              <Button size="lg" className="mt-6" onClick={() => input.current?.click()}>
                Choose file
              </Button>
              <p className="mt-4 text-[12px] text-ink-3">Word (.docx) or PDF, up to 20 MB</p>
            </>
          )}

          <input
            ref={input}
            type="file"
            accept={ACCEPT}
            className="sr-only"
            tabIndex={-1}
            aria-hidden
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (file) upload(file);
            }}
          />
        </div>

        {state.kind === "error" && (
          <div role="alert" className="mt-4 flex items-start gap-3 rounded-[var(--radius-panel)] bg-danger-tint p-4 text-danger">
            <CircleAlert className="mt-0.5 size-5 shrink-0" />
            <div className="min-w-0 flex-1">
              <p className="font-medium">{state.file ? `Couldn't upload ${state.file.name}` : "Couldn't upload"}</p>
              <p className="mt-0.5 text-[14px]">{state.message}</p>
            </div>
            {state.file && !check(state.file) && (
              <Button variant="secondary" size="sm" onClick={() => upload(state.file!)}>
                <RotateCw />
                Try again
              </Button>
            )}
          </div>
        )}

        <ul className="mt-10 grid gap-6 text-[14px] sm:grid-cols-3">
          <li>
            <p className="font-medium">1. Check the original</p>
            <p className="mt-1 text-ink-2">You see the document as it was read, block by block.</p>
          </li>
          <li>
            <p className="font-medium">2. Analyse with AI</p>
            <p className="mt-1 text-ink-2">AI suggests sections, fields and controls. Prose stays as text.</p>
          </li>
          <li>
            <p className="font-medium">3. Review and publish</p>
            <p className="mt-1 text-ink-2">Every field links back to its source. Nothing goes live until you publish.</p>
          </li>
        </ul>
      </div>
    </div>
  );
}
