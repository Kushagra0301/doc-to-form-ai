"use client";

import { useEffect } from "react";
import { animate, motion, useMotionValue, useReducedMotion, useTransform } from "framer-motion";

// A number that counts up to its value, like Originkit's "Rolling Counter".
// Screen readers get the final value straight away; only the visible digits animate.
export function RollingNumber({ value, format = (n) => n.toLocaleString("en-IN"), className }: { value: number; format?: (n: number) => string; className?: string }) {
  const reduce = useReducedMotion();
  const mv = useMotionValue(reduce ? value : 0);
  const text = useTransform(mv, (n) => format(Math.round(n)));

  useEffect(() => {
    if (reduce) {
      mv.set(value);
      return;
    }
    const a = animate(mv, value, { duration: 0.9, ease: [0.16, 1, 0.3, 1] });
    return () => a.stop();
  }, [value, reduce, mv]);

  return (
    <span className={className}>
      <span className="sr-only">{format(value)}</span>
      <motion.span aria-hidden className="tabular">
        {text}
      </motion.span>
    </span>
  );
}
