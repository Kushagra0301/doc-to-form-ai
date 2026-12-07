"use client";

import { useEffect, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";

const STAIRS = 8;
const KEY = "preloader-seen";

// A short "stairs" intro, after React Bits' Preloader: columns rise away one after another
// to reveal the app. Shown once per browser session, never longer than about a second,
// and skipped entirely for people who ask for reduced motion.
export function Preloader() {
  const reduce = useReducedMotion();
  const [show, setShow] = useState(true);
  const [count, setCount] = useState(0);

  useEffect(() => {
    let seen = false;
    try {
      seen = sessionStorage.getItem(KEY) === "1";
      sessionStorage.setItem(KEY, "1");
    } catch {}
    // Already seen, or reduced motion: CSS has hidden it before paint, so just unmount it.
    const duration = seen || reduce ? 0 : 700;
    const started = performance.now();
    let raf = 0;
    const tick = (now: number) => {
      const p = duration ? Math.min(1, (now - started) / duration) : 1;
      setCount(Math.round(p * 100));
      if (p < 1) raf = requestAnimationFrame(tick);
      else setTimeout(() => setShow(false), duration ? 120 : 0);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [reduce]);

  return (
    <AnimatePresence>
      {show && (
        <motion.div
          key="preloader"
          role="status"
          aria-live="polite"
          aria-label="Loading Doc-to-Form"
          className="preloader pointer-events-none fixed inset-0 z-[100] flex"
          exit={{ transition: { duration: 0.6 } }}
        >
          {Array.from({ length: STAIRS }, (_, i) => (
            <motion.span
              key={i}
              className="h-full flex-1 bg-invert"
              initial={{ y: 0 }}
              exit={{ y: "-100%" }}
              transition={{ duration: 0.45, ease: [0.76, 0, 0.24, 1], delay: i * 0.04 }}
            />
          ))}
          <motion.div
            className="absolute inset-0 flex flex-col items-center justify-center text-invert-ink"
            exit={{ opacity: 0 }}
            transition={{ duration: 0.15 }}
          >
            <span className="text-[22px] font-semibold tracking-[-0.03em]">Doc-to-Form</span>
            <span className="tabular mt-2 text-[13px] text-invert-ink-2">{count}%</span>
            <span className="mt-4 h-px w-40 overflow-hidden bg-invert-ink/15">
              <span className="block h-full bg-invert-ink" style={{ width: `${count}%` }} />
            </span>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
