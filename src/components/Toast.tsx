"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AlertCircle, CheckCircle2, RotateCcw, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { SPRING_UI } from "@/components/motion";
import { clampUndoDelay, DEFAULT_UNDO_DELAY_MS, scheduleUndoableAction, type CommitResult, type ScheduledUndo } from "@/lib/undo-queue";

type Kind = "success" | "error";

export interface UndoToastOptions {
  text: string;
  durationMs?: number;
  pendingKey?: string;
  onUndo: () => void;
  onCommit: () => Promise<CommitResult> | CommitResult;
  beacon?: { url: string; method?: "DELETE" | "POST" };
}

interface ToastItem {
  id: number;
  kind: Kind;
  text: string;
  durationMs: number;
  undoable?: boolean;
}

export interface ToastFn {
  (text: string, kind?: Kind): void;
  undo: (opts: UndoToastOptions) => void;
}

interface ToastCtxValue {
  push: (text: string, kind?: Kind) => void;
  undo: (opts: UndoToastOptions) => void;
}

const ToastCtx = createContext<ToastCtxValue>({ push: () => {}, undo: () => {} });
const PendingCtx = createContext<ReadonlySet<string>>(new Set());

export function useToast(): ToastFn {
  const ctx = useContext(ToastCtx);
  return useMemo(() => Object.assign((text: string, kind?: Kind) => ctx.push(text, kind), { undo: ctx.undo }), [ctx]);
}
export const usePendingActions = () => useContext(PendingCtx);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const [pendingKeys, setPendingKeys] = useState<Set<string>>(() => new Set());
  const seq = useRef(0);
  const timers = useRef<Map<number, number>>(new Map());
  const undoJobs = useRef<Map<number, { job: ScheduledUndo; key?: string; beacon?: UndoToastOptions["beacon"] }>>(new Map());

  const dismiss = useCallback((id: number) => {
    const t = timers.current.get(id);
    if (t !== undefined) {
      window.clearTimeout(t);
      timers.current.delete(id);
    }
    setItems((l) => l.filter((item) => item.id !== id));
  }, []);

  const releaseKey = useCallback((key?: string) => {
    if (!key) return;
    setPendingKeys((prev) => {
      if (!prev.has(key)) return prev;
      const next = new Set(prev);
      next.delete(key);
      return next;
    });
  }, []);

  useEffect(() => {
    const flushOnLeave = () => {
      for (const [, entry] of undoJobs.current) {
        if (entry.job.isPending() && entry.beacon) {
          fetch(entry.beacon.url, {
            method: entry.beacon.method ?? "DELETE",
            keepalive: true,
            credentials: "include",
            headers: { "x-requested-with": "fetch" },
          }).catch(() => {});
        }
      }
    };
    window.addEventListener("pagehide", flushOnLeave);
    const timerMap = timers.current;
    return () => {
      window.removeEventListener("pagehide", flushOnLeave);
      for (const t of timerMap.values()) window.clearTimeout(t);
      timerMap.clear();
    };
  }, []);

  const pushMessage = useCallback(
    (text: string, kind: Kind = "success") => {
      const id = ++seq.current;
      const durationMs = kind === "error" ? 7000 : 4000;
      setItems((l) => [...l.slice(-3), { id, kind, text, durationMs }]);
      const t = window.setTimeout(() => dismiss(id), durationMs);
      timers.current.set(id, t);
    },
    [dismiss],
  );

  const pushUndo = useCallback(
    (opts: UndoToastOptions) => {
      const id = ++seq.current;
      const durationMs = clampUndoDelay(opts.durationMs ?? DEFAULT_UNDO_DELAY_MS);
      if (opts.pendingKey) {
        setPendingKeys((prev) => {
          const next = new Set(prev);
          next.add(opts.pendingKey!);
          return next;
        });
      }
      const job = scheduleUndoableAction(id, {
        delayMs: durationMs,
        onUndo: opts.onUndo,
        onCommit: opts.onCommit,
        onError: (msg) => pushMessage(msg, "error"),
        onSettled: () => {
          undoJobs.current.delete(id);
          releaseKey(opts.pendingKey);
          dismiss(id);
        },
      });
      undoJobs.current.set(id, { job, key: opts.pendingKey, beacon: opts.beacon });
      setItems((l) => [...l.slice(-3), { id, kind: "success", text: opts.text, durationMs, undoable: true }]);
    },
    [dismiss, pushMessage, releaseKey],
  );

  const handleUndo = useCallback((id: number) => {
    const entry = undoJobs.current.get(id);
    if (!entry) return;
    entry.job.cancel();
  }, []);

  const handleDismissToast = useCallback(
    (t: ToastItem) => {
      const entry = undoJobs.current.get(t.id);
      if (entry) {
        // Dismissing an undo toast early commits immediately rather than dropping the user's delete.
        void entry.job.flush();
      }
      dismiss(t.id);
    },
    [dismiss],
  );

  const apiValue = useMemo<ToastCtxValue>(() => ({ push: pushMessage, undo: pushUndo }), [pushMessage, pushUndo]);

  return (
    <ToastCtx.Provider value={apiValue}>
      <PendingCtx.Provider value={pendingKeys}>
        {children}
        <div className="pointer-events-none fixed inset-x-3 top-3 z-[60] flex flex-col gap-2 sm:inset-x-auto sm:right-4 sm:top-4 sm:w-[min(92vw,380px)]" aria-live="polite">
          <AnimatePresence initial={false} mode="popLayout">
            {items.map((t) => (
              <motion.div
                key={t.id}
                layout="position"
                role={t.kind === "error" ? "alert" : "status"}
                initial={{ opacity: 0, x: 32, scale: 0.96 }}
                animate={{ opacity: 1, x: 0, scale: 1 }}
                exit={{ opacity: 0, x: 32, scale: 0.96, pointerEvents: "none" }}
                transition={SPRING_UI}
                className={`pointer-events-auto relative flex items-center gap-3 overflow-hidden rounded-xl border bg-white px-4 py-3 text-sm shadow-[0_16px_40px_-16px_rgba(15,23,42,0.45)] ${
                  t.kind === "error" ? "border-red-200" : "border-emerald-200"
                }`}
              >
                {t.kind === "error" ? (
                  <AlertCircle className="h-4 w-4 shrink-0 text-red-500" />
                ) : (
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-500" />
                )}
                <p className="min-w-0 flex-1 text-slate-700">{t.text}</p>
                {t.undoable && (
                  <button
                    type="button"
                    onClick={() => handleUndo(t.id)}
                    className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-slate-900 px-2.5 py-1 text-xs font-semibold text-white transition hover:bg-brand-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
                  >
                    <RotateCcw className="h-3 w-3" /> Undo
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => handleDismissToast(t)}
                  aria-label="Dismiss"
                  className="shrink-0 text-slate-400 hover:text-slate-600"
                >
                  <X className="h-4 w-4" />
                </button>
                {t.undoable && (
                  <motion.span
                    aria-hidden
                    className="pointer-events-none absolute inset-x-0 bottom-0 h-0.5 origin-left bg-gradient-to-r from-brand-600 to-amber-500"
                    initial={{ scaleX: 1 }}
                    animate={{ scaleX: 0 }}
                    transition={{ duration: t.durationMs / 1000, ease: "linear" }}
                  />
                )}
              </motion.div>
            ))}
          </AnimatePresence>
        </div>
      </PendingCtx.Provider>
    </ToastCtx.Provider>
  );
}
