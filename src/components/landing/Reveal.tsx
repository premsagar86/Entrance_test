"use client";

import type { ReactNode } from "react";
import { motion } from "motion/react";
import { SPRING_SOFT } from "@/components/motion";

/** Springs content into view cleanly on scroll. Respects reduced motion via MotionConfig. */
export function Reveal({ children, delay = 0, className = "" }: { children: ReactNode; delay?: number; className?: string }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.12 }}
      transition={{ ...SPRING_SOFT, delay: delay / 1000 }}
      className={className}
    >
      {children}
    </motion.div>
  );
}
