"use client";

import { useCallback, useEffect, useRef, useState } from "react";

const STORAGE_KEY = "aptitude:open-tabs";
const CHANNEL_NAME = "aptitude:tab-guard";
const HEARTBEAT_MS = 1000;
const STALE_MS = 3200;

export type TabKind = "portal" | "exam";

interface TabRecord {
  kind: TabKind;
  testId?: string;
  ts: number;
}

type TabMap = Record<string, TabRecord>;

function makeTabId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function readTabs(now = Date.now()): TabMap {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object") return {};
    const clean: TabMap = {};
    for (const [id, rec] of Object.entries(parsed as Record<string, unknown>)) {
      if (rec && typeof rec === "object" && typeof (rec as TabRecord).ts === "number" && now - (rec as TabRecord).ts <= STALE_MS) {
        clean[id] = rec as TabRecord;
      }
    }
    return clean;
  } catch {
    return {};
  }
}

function writeTabs(map: TabMap) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(map));
  } catch {
    /* ignore storage quota/privacy mode errors */
  }
}

export function countOtherTabs(map: TabMap, selfId: string, now = Date.now()): number {
  let count = 0;
  for (const [id, rec] of Object.entries(map)) {
    if (id !== selfId && now - rec.ts <= STALE_MS) count++;
  }
  return count;
}

/**
 * Coordinates open tabs of the platform so students cannot keep extra portal/test tabs open
 * when starting or taking an exam.
 */
export function useTabGuard(
  kind: TabKind,
  opts?: { testId?: string; enabled?: boolean; onExtraTabOpened?: (count: number) => void },
) {
  const enabled = opts?.enabled ?? true;
  const testId = opts?.testId;
  const [extraTabs, setExtraTabs] = useState(0);
  const [selfId] = useState(makeTabId);
  const channelRef = useRef<BroadcastChannel | null>(null);
  const onOpenRef = useRef(opts?.onExtraTabOpened);

  useEffect(() => {
    onOpenRef.current = opts?.onExtraTabOpened;
  }, [opts?.onExtraTabOpened]);

  useEffect(() => {
    if (!enabled || typeof window === "undefined") return;
    const peers = new Set<string>();

    const syncCount = (notifyIfNew = false) => {
      const now = Date.now();
      const map = readTabs(now);
      map[selfId] = { kind, testId, ts: now };
      writeTabs(map);
      const lsCount = countOtherTabs(map, selfId, now);
      const count = Math.max(lsCount, peers.size);
      setExtraTabs((prev) => {
        if (notifyIfNew && count > prev && count > 0) onOpenRef.current?.(count);
        return count;
      });
    };

    const removeSelf = () => {
      const map = readTabs();
      if (selfId in map) {
        delete map[selfId];
        writeTabs(map);
      }
      try {
        channelRef.current?.postMessage({ type: "BYE", id: selfId });
      } catch {}
    };

    let bc: BroadcastChannel | null = null;
    if (typeof BroadcastChannel !== "undefined") {
      bc = new BroadcastChannel(CHANNEL_NAME);
      channelRef.current = bc;
      bc.onmessage = (ev: MessageEvent<{ type?: string; id?: string }>) => {
        const msg = ev.data;
        if (!msg || !msg.id || msg.id === selfId) return;
        if (msg.type === "PING" || msg.type === "HELLO") {
          const isNew = !peers.has(msg.id);
          peers.add(msg.id);
          try {
            bc?.postMessage({ type: "PONG", id: selfId, kind });
          } catch {}
          syncCount(isNew);
        } else if (msg.type === "PONG") {
          peers.add(msg.id);
          syncCount(false);
        } else if (msg.type === "BYE") {
          peers.delete(msg.id);
          syncCount(false);
        } else if (msg.type === "CLOSE_OTHERS" && kind === "portal") {
          // Attempt to close idle portal tabs when an exam requests single-tab exclusivity.
          window.close();
        }
      };
      try {
        bc.postMessage({ type: "PING", id: selfId, kind });
      } catch {}
    }

    const onStorage = (e: StorageEvent) => {
      if (e.key === STORAGE_KEY) syncCount(true);
    };

    syncCount(false);
    const heartbeat = window.setInterval(() => {
      // Prune peers that stopped updating localStorage, while keeping real-time BC pings fresh.
      const map = readTabs();
      for (const peerId of [...peers]) {
        if (!(peerId in map)) peers.delete(peerId);
      }
      syncCount(false);
      try {
        bc?.postMessage({ type: "PING", id: selfId, kind });
      } catch {}
    }, HEARTBEAT_MS);

    window.addEventListener("storage", onStorage);
    window.addEventListener("pagehide", removeSelf);
    window.addEventListener("beforeunload", removeSelf);

    return () => {
      window.clearInterval(heartbeat);
      window.removeEventListener("storage", onStorage);
      window.removeEventListener("pagehide", removeSelf);
      window.removeEventListener("beforeunload", removeSelf);
      removeSelf();
      bc?.close();
      channelRef.current = null;
    };
  }, [enabled, kind, selfId, testId]);

  const requestCloseOtherTabs = useCallback(() => {
    try {
      channelRef.current?.postMessage({ type: "CLOSE_OTHERS", id: selfId });
    } catch {}
  }, [selfId]);

  return { extraTabs, requestCloseOtherTabs };
}
