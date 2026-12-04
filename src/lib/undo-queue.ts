export const DEFAULT_UNDO_DELAY_MS = 7000;
const MIN_UNDO_DELAY_MS = 5000;
const MAX_UNDO_DELAY_MS = 10_000;

export type CommitResult = void | { ok: boolean; error?: string };

export interface ScheduledUndo {
  id: number;
  cancel: () => boolean;
  flush: () => Promise<void>;
  isPending: () => boolean;
}

/** Clamps Undo toast delay to the 5–10s window so reversible actions always leave time to recover. */
export function clampUndoDelay(ms = DEFAULT_UNDO_DELAY_MS): number {
  if (!Number.isFinite(ms)) return DEFAULT_UNDO_DELAY_MS;
  return Math.min(MAX_UNDO_DELAY_MS, Math.max(MIN_UNDO_DELAY_MS, Math.round(ms)));
}

/**
 * Schedules a reversible action's backend request behind a 5–10s Undo window.
 * If Undo is clicked before the timer fires, `onUndo` runs and `onCommit` never executes.
 * If `onCommit` fails, `onUndo` rolls back the optimistic UI change automatically.
 */
export function scheduleUndoableAction(
  id: number,
  opts: {
    delayMs?: number;
    onCommit: () => Promise<CommitResult> | CommitResult;
    onUndo: () => void;
    onSettled?: (committed: boolean) => void;
    onError?: (message: string) => void;
  },
): ScheduledUndo {
  const delay = clampUndoDelay(opts.delayMs);
  let settled = false;

  const commit = async () => {
    if (settled) return;
    settled = true;
    clearTimeout(timer);
    try {
      const result = await opts.onCommit();
      if (result && typeof result === "object" && result.ok === false) {
        opts.onUndo();
        opts.onError?.(result.error || "Action failed. Restored.");
        opts.onSettled?.(false);
        return;
      }
      opts.onSettled?.(true);
    } catch (err) {
      opts.onUndo();
      opts.onError?.(err instanceof Error && err.message ? err.message : "Action failed. Restored.");
      opts.onSettled?.(false);
    }
  };

  const timer = setTimeout(() => {
    void commit();
  }, delay);

  return {
    id,
    cancel: () => {
      if (settled) return false;
      settled = true;
      clearTimeout(timer);
      opts.onUndo();
      opts.onSettled?.(false);
      return true;
    },
    flush: commit,
    isPending: () => !settled,
  };
}
