"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { motion, stagger, useAnimate, useReducedMotion } from "framer-motion";
import { useTheme } from "@/lib/theme";
import { cn } from "@/lib/utils";

/**
 * Scan button: corner brackets grow, a scanline sweeps down and the label glitches on hover or focus.
 * Adapted from Originkit's "Scan Grid Button" (https://www.originkit.dev/). Changes here: theme colours,
 * keyboard focus triggers the effect, disabled state, an `active` mode that keeps scanning while
 * work runs (the AI analysis), and prefers-reduced-motion turns the motion off.
 */

const SCAN_BAND = 65;
const SCAN_FROM = "-100%";
const SCAN_TO = `${(100 / SCAN_BAND) * 100}%`;
const IDLE_ARM = 8;
const HOVER_ARM = 65;
const CLEAR_SPLIT = "0px 0px 0px rgba(255,0,80,0), 0px 0px 0px rgba(0,220,255,0)";
const T = { type: "tween" as const, ease: "easeInOut" as const, duration: 0.3 };

const arm = (pct: number, w: number, h: number) => ((pct / 100) * Math.min(w, h)) / 2;

// Four corner brackets as SVG paths, rounded to match the button's corner radius.
function corners(w: number, h: number, r: number, a: number) {
  const R0 = Math.min(r, w / 2, h / 2);
  const o = 0.75;
  const R = Math.max(0.01, R0 - o);
  const ah = Math.min(a, Math.max(0, h / 2 - R0));
  const aw = Math.min(a, Math.max(0, w / 2 - R0));
  return {
    tl: `M ${o} ${R0 + ah} L ${o} ${R0} A ${R} ${R} 0 0 1 ${R0} ${o} L ${R0 + aw} ${o}`,
    tr: `M ${w - R0 - aw} ${o} L ${w - R0} ${o} A ${R} ${R} 0 0 1 ${w - o} ${R0} L ${w - o} ${R0 + ah}`,
    br: `M ${w - o} ${h - R0 - ah} L ${w - o} ${h - R0} A ${R} ${R} 0 0 1 ${w - R0} ${h - o} L ${w - R0 - aw} ${h - o}`,
    bl: `M ${R0 + aw} ${h - o} L ${R0} ${h - o} A ${R} ${R} 0 0 1 ${o} ${h - R0} L ${o} ${h - R0 - ah}`,
  };
}

export function ScanButton({
  children,
  label,
  icon,
  onClick,
  disabled,
  active,
  radius = 10,
  glitch = 1.5,
  className,
}: {
  children: string;
  // Accessible name, if it should differ from the visible text.
  label?: string;
  icon?: React.ReactNode;
  onClick?: () => void;
  disabled?: boolean;
  // Keep scanning (for example while the analysis runs).
  active?: boolean;
  radius?: number;
  glitch?: number;
  className?: string;
}) {
  const [scope, animate] = useAnimate<HTMLButtonElement>();
  const reduce = useReducedMotion();
  const { theme } = useTheme();
  const scanColor = theme === "dark" ? "#c9971a" : "#f5c84c";
  const [dim, setDim] = useState({ w: 200, h: 48 });
  const loop = useRef<{ stop: () => void } | null>(null);
  const engaged = useRef(false);

  useLayoutEffect(() => {
    const el = scope.current;
    if (!el) return;
    const read = () => el.clientWidth > 0 && setDim((d) => (d.w === el.clientWidth && d.h === el.clientHeight ? d : { w: el.clientWidth, h: el.clientHeight }));
    read();
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, [scope]);

  const idle = useMemo(() => corners(dim.w, dim.h, radius, arm(IDLE_ARM, dim.w, dim.h)), [dim, radius]);

  const engage = useCallback(() => {
    if (!scope.current || reduce || disabled) return;
    engaged.current = true;
    const p = corners(dim.w, dim.h, radius, arm(HOVER_ARM, dim.w, dim.h));
    const filter = `drop-shadow(0px 0px 4px ${scanColor})`;
    for (const k of ["tl", "tr", "br", "bl"] as const) animate(`.b-${k}`, { d: p[k], filter }, T);
    loop.current?.stop();
    animate(".scanline", { opacity: 1 }, { duration: 0.15 });
    loop.current = animate(".scanline", { y: [SCAN_FROM, SCAN_TO] }, { duration: 1.6, ease: "linear", repeat: Infinity });
    animate(
      ".char",
      {
        x: [0, -glitch, glitch, -glitch, 0],
        textShadow: [
          CLEAR_SPLIT,
          `${glitch}px 0px 0px rgba(255,0,80,0.75), ${-glitch}px 0px 0px rgba(0,220,255,0.75)`,
          `${-glitch}px 0px 0px rgba(255,0,80,0.75), ${glitch}px 0px 0px rgba(0,220,255,0.75)`,
          CLEAR_SPLIT,
          CLEAR_SPLIT,
        ],
      },
      { duration: 0.32, ease: "easeOut", delay: stagger(0.03) },
    );
  }, [animate, scope, dim, radius, scanColor, glitch, reduce, disabled]);

  const release = useCallback(() => {
    if (!scope.current || active) return;
    engaged.current = false;
    const filter = `drop-shadow(0px 0px 0px ${scanColor})`;
    for (const k of ["tl", "tr", "br", "bl"] as const) animate(`.b-${k}`, { d: idle[k], filter }, T);
    const running = loop.current;
    animate(".scanline", { opacity: 0 }, { duration: 0.2 }).then(() => running?.stop());
    animate(".char", { x: 0, textShadow: CLEAR_SPLIT }, T);
  }, [animate, scope, idle, scanColor, active]);

  // "active" keeps the scan running until the work finishes.
  useEffect(() => {
    if (active) engage();
    else if (engaged.current) release();
  }, [active, engage, release]);

  useEffect(() => () => loop.current?.stop(), []);

  return (
    <button
      ref={scope}
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label ?? children}
      aria-busy={active || undefined}
      onMouseEnter={engage}
      onMouseLeave={release}
      onFocus={engage}
      onBlur={release}
      style={{ borderRadius: radius }}
      className={cn(
        "relative inline-flex h-12 items-center justify-center gap-2.5 overflow-hidden bg-primary px-6 text-[15px] font-medium text-on-primary outline-offset-2 transition-[opacity,transform] duration-150 active:translate-y-px disabled:cursor-not-allowed disabled:opacity-50 [&_svg]:size-4",
        className,
      )}
    >
      <svg aria-hidden className="pointer-events-none absolute inset-0 z-[2] size-full overflow-visible" viewBox={`0 0 ${dim.w} ${dim.h}`} preserveAspectRatio="none">
        {(["tl", "tr", "br", "bl"] as const).map((k) => (
          <motion.path key={k} className={`b-${k}`} d={idle[k]} stroke={scanColor} strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" fill="none" />
        ))}
      </svg>

      <div className="scanline pointer-events-none absolute top-0 left-0 z-[1] w-full opacity-0" style={{ height: `${SCAN_BAND}%` }} aria-hidden>
        <div className="absolute inset-0" style={{ background: `linear-gradient(180deg, transparent 0%, color-mix(in srgb, ${scanColor} 45%, transparent) 100%)` }} />
        <div className="absolute bottom-0 left-0 h-0.5 w-full" style={{ background: scanColor, boxShadow: `0 0 6px 0 ${scanColor}` }} />
      </div>

      {icon && <span className="relative z-[3] flex">{icon}</span>}
      <span className="relative z-[3] inline-block whitespace-pre" aria-hidden>
        {children.split("").map((c, i) => (
          <motion.span key={i} className="char inline-block">
            {c === " " ? " " : c}
          </motion.span>
        ))}
      </span>
    </button>
  );
}
