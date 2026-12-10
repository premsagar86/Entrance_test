"use client";

import { useEffect, useRef } from "react";
import { invalidateApiCache } from "@/lib/client-api";

export type LiveEventKind = "tests" | "results";

const CHANNEL_NAME = "aptitude:live-updates";
const STORAGE_KEY = "aptitude:live-ping";
const STREAM_URL = "/api/student/stream";
const COALESCE_MS = 80;

/** Validates whether an incoming live event kind matches the watched kinds. */
export function shouldHandleLiveEvent(kind: unknown, watched: readonly LiveEventKind[]): boolean {
  return typeof kind === "string" && (watched as readonly string[]).includes(kind);
}

/** Notifies open tabs in the same browser immediately (< 1ms) after an admin publish/release/update. */
export function notifyLiveUpdate(kind: LiveEventKind, testId?: string) {
  if (typeof window === "undefined") return;
  const payload = { kind, ...(testId ? { testId } : {}), at: Date.now(), nonce: Math.random() };
  try {
    if (typeof BroadcastChannel !== "undefined") {
      const bc = new BroadcastChannel(CHANNEL_NAME);
      bc.postMessage(payload);
      bc.close();
    }
  } catch {
    /* ignore BroadcastChannel errors */
  }
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
  } catch {
    /* ignore storage quota/privacy errors */
  }
}

/**
 * Subscribes a student portal view to real-time backend SSE pushes, same-browser BroadcastChannel/storage
 * notifications, and instant tab-focus/visibility re-syncs.
 */
export function useStudentLiveUpdates(kinds: readonly LiveEventKind[], onUpdate: () => void) {
  const onUpdateRef = useRef(onUpdate);
  const kindsKey = kinds.join(",");

  useEffect(() => {
    onUpdateRef.current = onUpdate;
  }, [onUpdate]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const watched = (kindsKey ? kindsKey.split(",") : []) as LiveEventKind[];
    let lastTrigger = 0;

    const trigger = () => {
      const now = Date.now();
      if (now - lastTrigger < COALESCE_MS) return;
      lastTrigger = now;
      invalidateApiCache("/api/student/");
      onUpdateRef.current();
    };

    let es: EventSource | null = null;
    let needsResyncOnOpen = false;
    if (typeof EventSource !== "undefined") {
      es = new EventSource(STREAM_URL);
      es.addEventListener("update", (ev: MessageEvent<string>) => {
        try {
          const parsed = JSON.parse(ev.data) as { kind?: unknown };
          if (shouldHandleLiveEvent(parsed.kind, watched)) trigger();
        } catch {
          trigger();
        }
      });
      es.onopen = () => {
        if (needsResyncOnOpen) {
          needsResyncOnOpen = false;
          trigger();
        }
      };
      es.onerror = () => {
        needsResyncOnOpen = true;
      };
    }

    let bc: BroadcastChannel | null = null;
    if (typeof BroadcastChannel !== "undefined") {
      bc = new BroadcastChannel(CHANNEL_NAME);
      bc.onmessage = (ev: MessageEvent<{ kind?: unknown }>) => {
        if (shouldHandleLiveEvent(ev.data?.kind, watched)) trigger();
      };
    }

    const onStorage = (e: StorageEvent) => {
      if (e.key !== STORAGE_KEY || !e.newValue) return;
      try {
        const parsed = JSON.parse(e.newValue) as { kind?: unknown };
        if (shouldHandleLiveEvent(parsed.kind, watched)) trigger();
      } catch {
        trigger();
      }
    };

    const onVisible = () => {
      if (document.visibilityState === "visible") trigger();
    };
    const onFocus = () => trigger();

    window.addEventListener("storage", onStorage);
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVisible);

    return () => {
      es?.close();
      bc?.close();
      window.removeEventListener("storage", onStorage);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [kindsKey]);
}
