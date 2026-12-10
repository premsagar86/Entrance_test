export type LiveEventKind = "tests" | "results" | "profile";

export const LIVE_CHANNEL_NAME = "aptitude:live-updates";
export const LIVE_STORAGE_KEY = "aptitude:live-ping";

/** Validates whether an incoming live event kind matches the watched kinds. */
export function shouldHandleLiveEvent(kind: unknown, watched: readonly LiveEventKind[]): boolean {
  return typeof kind === "string" && (watched as readonly string[]).includes(kind);
}

/** Notifies open tabs in the same browser immediately (< 1ms) after an admin change. */
export function notifyLiveUpdate(kind: LiveEventKind, testId?: string) {
  if (typeof window === "undefined") return;
  const payload = { kind, ...(testId ? { testId } : {}), at: Date.now(), nonce: Math.random() };
  try {
    if (typeof BroadcastChannel !== "undefined") {
      const bc = new BroadcastChannel(LIVE_CHANNEL_NAME);
      bc.postMessage(payload);
      bc.close();
    }
  } catch {
    /* ignore BroadcastChannel errors */
  }
  try {
    localStorage.setItem(LIVE_STORAGE_KEY, JSON.stringify(payload));
  } catch {
    /* ignore storage quota/privacy errors */
  }
}
