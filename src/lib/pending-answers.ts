export type PendingMap = Record<string, number | null>;

const prefix = "at_pending:";

function keyFor(attemptId: string): string {
  return `${prefix}${attemptId}`;
}

/** Reads un-flushed answers for an attempt from localStorage, ignoring corrupt or unknown data. */
export function readPendingAnswers(attemptId: string, storage?: Pick<Storage, "getItem">): PendingMap {
  if (!attemptId) return {};
  try {
    const store = storage ?? (typeof window !== "undefined" ? window.localStorage : undefined);
    const raw = store?.getItem(keyFor(attemptId));
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const out: PendingMap = {};
    for (const [qid, val] of Object.entries(parsed)) {
      if (typeof qid === "string" && qid.length > 0 && (val === null || (typeof val === "number" && Number.isInteger(val) && val >= 0 && val <= 5))) {
        out[qid] = val;
      }
    }
    return out;
  } catch {
    return {};
  }
}

/** Persists pending answers to localStorage (or clears the key when empty). Best-effort: never throws. */
export function writePendingAnswers(
  attemptId: string,
  pending: Map<string, number | null>,
  storage?: Pick<Storage, "setItem" | "removeItem">,
): void {
  if (!attemptId) return;
  try {
    const store = storage ?? (typeof window !== "undefined" ? window.localStorage : undefined);
    if (!store) return;
    if (pending.size === 0) {
      store.removeItem(keyFor(attemptId));
    } else {
      store.setItem(keyFor(attemptId), JSON.stringify(Object.fromEntries(pending)));
    }
  } catch {
    /* storage full or blocked in private mode; in-memory pending map still works */
  }
}

export function clearPendingAnswers(attemptId: string, storage?: Pick<Storage, "removeItem">): void {
  if (!attemptId) return;
  try {
    const store = storage ?? (typeof window !== "undefined" ? window.localStorage : undefined);
    store?.removeItem(keyFor(attemptId));
  } catch {
    /* ignore */
  }
}

/**
 * Merges server-saved answers with any un-flushed local answers, keeping only known question IDs
 * so stale keys from an old payload cannot fail validation.
 */
export function mergeRecoveredAnswers(
  serverAnswers: Record<string, number | null>,
  localPending: PendingMap,
  validQuestionIds: Iterable<string>,
): { merged: Record<string, number | null>; recovered: Map<string, number | null> } {
  const valid = new Set(validQuestionIds);
  const merged: Record<string, number | null> = { ...serverAnswers };
  const recovered = new Map<string, number | null>();
  for (const [qid, val] of Object.entries(localPending)) {
    if (!valid.has(qid)) continue;
    merged[qid] = val;
    recovered.set(qid, val);
  }
  return { merged, recovered };
}
