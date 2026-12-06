"use client";

import { useEffect, useState } from "react";

export type CountdownTone = "normal" | "warning" | "critical";

/** Formats remaining milliseconds into a readable decreasing countdown string. */
export function formatCountdown(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000));
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const mm = String(m).padStart(2, "0");
  const ss = String(sec).padStart(2, "0");
  if (d > 0) return `${d}d ${String(h).padStart(2, "0")}:${mm}:${ss}`;
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

export function countdownTone(ms: number): CountdownTone {
  if (ms <= 5 * 60_000) return "critical";
  if (ms <= 15 * 60_000) return "warning";
  return "normal";
}

/** Provides a live server-synced timestamp (`Date.now() + offsetMs`) while `active` is true. */
export function useServerNow(offsetMs: number, active: boolean, tickMs = 1000): number {
  const [clientNow, setClientNow] = useState(() => Date.now());

  useEffect(() => {
    if (!active) return;
    const t = window.setInterval(() => setClientNow(Date.now()), tickMs);
    return () => window.clearInterval(t);
  }, [active, tickMs]);

  return clientNow + offsetMs;
}
