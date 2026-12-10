"use client";

import { useEffect, useRef } from "react";
import { invalidateApiCache } from "@/lib/client-api";
import { LIVE_CHANNEL_NAME, LIVE_STORAGE_KEY, notifyLiveUpdate, shouldHandleLiveEvent, type LiveEventKind } from "@/lib/live-channel";

export { notifyLiveUpdate, shouldHandleLiveEvent, type LiveEventKind };

const STREAM_URL = "/api/student/stream";
const COALESCE_MS = 80;
const RECONNECT_MS = 3000;

interface Listener {
  watched: LiveEventKind[];
  onTrigger: () => void;
  lastTrigger: number;
}

const listeners = new Set<Listener>();
let teardownHub: (() => void) | null = null;

function dispatch(kind?: LiveEventKind) {
  invalidateApiCache("/api/student/");
  const now = Date.now();
  for (const sub of [...listeners]) {
    if (kind && !shouldHandleLiveEvent(kind, sub.watched)) continue;
    if (now - sub.lastTrigger < COALESCE_MS) continue;
    sub.lastTrigger = now;
    sub.onTrigger();
  }
}

function startHub(): () => void {
  let es: EventSource | null = null;
  let bc: BroadcastChannel | null = null;
  let reconnectTimer: number | null = null;
  let needsResyncOnOpen = false;
  let disposed = false;

  const clearReconnect = () => {
    if (reconnectTimer !== null) {
      window.clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
  };

  const connectStream = () => {
    if (disposed || typeof EventSource === "undefined") return;
    clearReconnect();
    es?.close();
    es = new EventSource(STREAM_URL);
    es.addEventListener("update", (ev: MessageEvent<string>) => {
      try {
        const parsed = JSON.parse(ev.data) as { kind?: LiveEventKind };
        dispatch(parsed.kind);
      } catch {
        dispatch();
      }
    });
    es.onopen = () => {
      if (needsResyncOnOpen) {
        needsResyncOnOpen = false;
        dispatch();
      }
    };
    es.onerror = () => {
      needsResyncOnOpen = true;
      if (es && es.readyState === EventSource.CLOSED && !disposed && reconnectTimer === null) {
        reconnectTimer = window.setTimeout(() => {
          reconnectTimer = null;
          connectStream();
        }, RECONNECT_MS);
      }
    };
  };

  connectStream();

  if (typeof BroadcastChannel !== "undefined") {
    bc = new BroadcastChannel(LIVE_CHANNEL_NAME);
    bc.onmessage = (ev: MessageEvent<{ kind?: LiveEventKind }>) => {
      dispatch(ev.data?.kind);
    };
  }

  const onStorage = (e: StorageEvent) => {
    if (e.key !== LIVE_STORAGE_KEY || !e.newValue) return;
    try {
      const parsed = JSON.parse(e.newValue) as { kind?: LiveEventKind };
      dispatch(parsed.kind);
    } catch {
      dispatch();
    }
  };

  const onVisible = () => {
    if (document.visibilityState === "visible") dispatch();
  };
  const onFocus = () => dispatch();
  const onOnline = () => {
    dispatch();
    if (!es || es.readyState === EventSource.CLOSED) connectStream();
  };

  window.addEventListener("storage", onStorage);
  window.addEventListener("focus", onFocus);
  window.addEventListener("online", onOnline);
  document.addEventListener("visibilitychange", onVisible);

  return () => {
    disposed = true;
    clearReconnect();
    es?.close();
    bc?.close();
    window.removeEventListener("storage", onStorage);
    window.removeEventListener("focus", onFocus);
    window.removeEventListener("online", onOnline);
    document.removeEventListener("visibilitychange", onVisible);
  };
}

/**
 * Subscribes a student portal view to a shared real-time SSE stream, same-browser broadcasts,
 * and instant tab-focus/visibility/online re-syncs without needing manual page refreshes.
 */
export function useStudentLiveUpdates(kinds: readonly LiveEventKind[], onUpdate: () => void) {
  const onUpdateRef = useRef(onUpdate);
  const kindsKey = kinds.join(",");

  useEffect(() => {
    onUpdateRef.current = onUpdate;
  }, [onUpdate]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const sub: Listener = {
      watched: (kindsKey ? kindsKey.split(",") : []) as LiveEventKind[],
      onTrigger: () => onUpdateRef.current(),
      lastTrigger: 0,
    };
    listeners.add(sub);
    if (!teardownHub) {
      teardownHub = startHub();
    }
    return () => {
      listeners.delete(sub);
      if (listeners.size === 0 && teardownHub) {
        teardownHub();
        teardownHub = null;
      }
    };
  }, [kindsKey]);
}
