"use client";

import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { AnimatePresence, MotionConfig, motion } from "motion/react";

/** Interruptible spring configs: reverse from current position and velocity on interruption. */
export const SPRING_UI = { type: "spring", stiffness: 440, damping: 34, mass: 0.85 } as const;
export const SPRING_SOFT = { type: "spring", stiffness: 300, damping: 30, mass: 0.95 } as const;
export const SPRING_BLADE = { type: "spring", stiffness: 210, damping: 27, mass: 1.05 } as const;

/** Global motion boundary respecting prefers-reduced-motion automatically. */
export function MotionRoot({ children }: { children: ReactNode }) {
  return <MotionConfig reducedMotion="user">{children}</MotionConfig>;
}

/** Interruptible spring entrance wrapper (replaces CSS @keyframes reveals). */
export function SpringIn({
  children,
  delay = 0,
  y = 14,
  scale = 1,
  className = "",
  style,
}: {
  children: ReactNode;
  delay?: number;
  y?: number;
  scale?: number;
  className?: string;
  style?: CSSProperties;
}) {
  return (
    <motion.div
      initial={{ opacity: 0, y, scale }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ ...SPRING_SOFT, delay }}
      className={className}
      style={style}
    >
      {children}
    </motion.div>
  );
}

/** Animates a number from 0 to `value` once, when it first scrolls into view. */
export function useCountUp(value: number, duration = 900) {
  const ref = useRef<HTMLSpanElement>(null);
  const [shown, setShown] = useState(value);

  useEffect(() => {
    const el = ref.current;
    if (!el || window.matchMedia("(prefers-reduced-motion: reduce)").matches || !Number.isFinite(value)) {
      setShown(value);
      return;
    }
    setShown(0);
    let raf = 0;
    const run = () => {
      const t0 = performance.now();
      const tick = (now: number) => {
        const p = Math.min(1, (now - t0) / duration);
        setShown(Math.round(value * (1 - Math.pow(1 - p, 3))));
        if (p < 1) raf = requestAnimationFrame(tick);
      };
      raf = requestAnimationFrame(tick);
    };
    if (!("IntersectionObserver" in window)) {
      run();
      return () => cancelAnimationFrame(raf);
    }
    const io = new IntersectionObserver(([e]) => {
      if (e.isIntersecting) {
        io.disconnect();
        run();
      }
    });
    io.observe(el);
    return () => {
      io.disconnect();
      cancelAnimationFrame(raf);
    };
  }, [value, duration]);

  return { ref, shown };
}

export function CountUp({ value, suffix = "", className = "", duration }: { value: number; suffix?: string; className?: string; duration?: number }) {
  const { ref, shown } = useCountUp(value, duration);
  return (
    <span ref={ref} className={className}>
      {shown.toLocaleString()}
      {suffix}
    </span>
  );
}

/** Smooth spring expand/collapse: turns around smoothly when toggled mid-flight and never blocks input. */
export function Expand({ open, children }: { open: boolean; children: ReactNode }) {
  return (
    <AnimatePresence initial={false}>
      {open && (
        <motion.div
          key="expand"
          initial={{ height: 0, opacity: 0 }}
          animate={{ height: "auto", opacity: 1 }}
          exit={{ height: 0, opacity: 0, transitionEnd: { pointerEvents: "none" } }}
          transition={SPRING_UI}
          style={{ overflow: "hidden" }}
        >
          {children}
        </motion.div>
      )}
    </AnimatePresence>
  );
}
