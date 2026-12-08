"use client";

import { useEffect, useRef, useState } from "react";
import { useAnimate, useReducedMotion } from "framer-motion";
import { Check, Copy, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { Button, type ButtonProps } from "./button";
import { Tooltip } from "./misc";

// Buttons that answer every click (spinner, then a tick, or a shake when it fails), say why
// they're grey, and offer Undo. One version of each, used everywhere.
// Motion stays short (150-400 ms) and is dropped for people who ask for reduced motion: the
// state change (icon, label, announcement) still happens.

const DONE_MS = 1200;

// A one-off horizontal shake for "that didn't work". With reduced motion it does nothing;
// the error text that goes with it carries the message.
export function useShake<T extends Element = HTMLElement>() {
  const [scope, animate] = useAnimate<T>();
  const reduce = useReducedMotion();
  const shake = () => {
    if (reduce || !scope.current) return;
    animate(scope.current, { x: [0, -6, 6, -4, 4, 0] }, { duration: 0.32, ease: "easeOut" });
  };
  return [scope, shake] as const;
}

type Phase = "idle" | "busy" | "done";

// A button for anything that calls the server. While it works it shows a spinner and can't be
// clicked again; then a tick and `doneLabel` for a moment; if the action throws or returns false
// it shakes; if it returns "cancel" it just goes back to normal. `onDone` runs after the tick has been seen (for example to change page).
export function ActionButton({
  onAction,
  onDone,
  doneLabel = "Done",
  busyLabel,
  children,
  disabled,
  ...props
}: Omit<ButtonProps, "onClick" | "loading"> & {
  onAction: () => Promise<unknown>;
  onDone?: () => void;
  doneLabel?: string;
  busyLabel?: string;
}) {
  const [phase, setPhase] = useState<Phase>("idle");
  const [scope, shake] = useShake<HTMLSpanElement>();
  const [said, setSaid] = useState("");
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => void (alive.current = false);
  }, []);

  // A ref as well as state: two quick clicks both arrive before React re-renders.
  const running = useRef(false);
  async function run() {
    if (running.current) return;
    running.current = true;
    setPhase("busy");
    setSaid(busyLabel ?? "Working");
    let result: unknown = false;
    try {
      result = await onAction();
    } catch {
      result = false;
    }
    running.current = false;
    if (!alive.current) return;
    // "cancel": the action handed over to something else (a confirm dialog), so no tick and no shake.
    if (result === "cancel") {
      setPhase("idle");
      setSaid("");
      return;
    }
    const ok = result !== false;
    if (!ok) {
      setPhase("idle");
      setSaid("That didn't work");
      shake();
      return;
    }
    setPhase("done");
    setSaid(doneLabel);
    setTimeout(() => {
      if (!alive.current) return;
      setPhase("idle");
      onDone?.();
    }, DONE_MS);
  }

  return (
    <span ref={scope} className="inline-flex">
      <Button {...props} disabled={disabled || phase !== "idle"} aria-busy={phase === "busy" || undefined} onClick={run} className={cn(phase !== "idle" && "disabled:opacity-100", props.className)}>
        {phase === "busy" ? <Loader2 className="animate-spin" /> : phase === "done" ? <Check className="animate-[pop_250ms_var(--ease-spring)]" /> : null}
        {phase === "done" ? doneLabel : children}
      </Button>
      <span role="status" className="sr-only">
        {said}
      </span>
    </span>
  );
}

// Copies text and says "Copied" on the button itself for a moment.
export function useCopied() {
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  async function copy(text: string | (() => string)) {
    try {
      await navigator.clipboard.writeText(typeof text === "function" ? text() : text);
      setCopied(true);
      clearTimeout(timer.current);
      timer.current = setTimeout(() => setCopied(false), DONE_MS);
      return true;
    } catch {
      toast.error("Couldn't copy", { description: "Your browser blocked the clipboard." });
      return false;
    }
  }
  return { copied, copy };
}

export function CopyButton({ text, label = "Copy", copiedLabel = "Copied", ...props }: Omit<ButtonProps, "onClick"> & { text: string | (() => string); label?: string; copiedLabel?: string }) {
  const { copied, copy } = useCopied();
  return (
    <>
      <Button variant="secondary" {...props} onClick={() => copy(text)}>
        {copied ? <Check className="animate-[pop_250ms_var(--ease-spring)]" /> : <Copy />}
        {copied ? copiedLabel : label}
      </Button>
      <span role="status" className="sr-only">
        {copied ? copiedLabel : ""}
      </span>
    </>
  );
}

// Wraps a button that may be disabled and says why: in a tooltip on hover and keyboard focus,
// and to screen readers. A disabled button can't take focus, so the wrapper does.
export function WhyDisabled({ reason, children, className }: { reason: string | null | undefined; children: React.ReactNode; className?: string }) {
  if (!reason) return <>{children}</>;
  return (
    <Tooltip content={reason}>
      <span tabIndex={0} aria-label={`Disabled: ${reason}`} className={cn("inline-flex rounded-[var(--radius-control)]", className)}>
        {children}
      </span>
    </Tooltip>
  );
}

// A toast with an Undo button, for removals that are safe to take back.
export function undoToast(message: string, undo: () => void, description?: string) {
  toast(message, {
    description,
    duration: 6000,
    action: { label: "Undo", onClick: undo },
  });
}
