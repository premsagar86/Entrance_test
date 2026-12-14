import type { Request, Response } from "express";

export type LiveEventKind = "tests" | "results" | "profile";

export interface LiveEventPayload {
  id: number;
  kind: LiveEventKind;
  testId?: string;
  at: number;
}

interface Subscriber {
  studentId: string;
  adminId?: string;
  res: Response;
  cleanup: () => void;
}

const MAX_CONNS_PER_STUDENT = 5;
const HEARTBEAT_MS = 20_000;

let nextEventId = 1;
const subscribers = new Set<Subscriber>();

/** Checks whether a live event is relevant to a given subscriber (student + tenant scoped). */
export function matchesSubscriber(
  subStudentId: string,
  targetStudentId?: string,
  subAdminId?: string,
  targetAdminId?: string,
): boolean {
  if (targetStudentId && subStudentId !== targetStudentId) return false;
  if (targetAdminId && subAdminId !== targetAdminId) return false;
  return true;
}

/** Subscribes an authenticated student to real-time SSE notifications (`tests` / `results`). */
export function subscribeStudentStream(studentId: string, req: Request, res: Response, adminId?: string) {
  // Prune oldest sockets for this student if they have too many open streams.
  const owned = [...subscribers].filter((s) => s.studentId === studentId);
  while (owned.length >= MAX_CONNS_PER_STUDENT) {
    const oldest = owned.shift();
    oldest?.cleanup();
  }

  res.status(200);
  res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
  res.setHeader("Cache-Control", "no-cache, no-transform");
  res.setHeader("Connection", "keep-alive");
  res.setHeader("X-Accel-Buffering", "no");
  res.flushHeaders?.();

  res.write(`: connected\n\nevent: ready\ndata: ${JSON.stringify({ at: Date.now() })}\n\n`);

  let closed = false;
  const heartbeat = setInterval(() => {
    if (closed) return;
    try {
      res.write(": ping\n\n");
    } catch {
      cleanup();
    }
  }, HEARTBEAT_MS);

  const cleanup = () => {
    if (closed) return;
    closed = true;
    clearInterval(heartbeat);
    subscribers.delete(sub);
    try {
      if (!res.writableEnded) res.end();
    } catch {
      /* ignore closed socket */
    }
  };

  const sub: Subscriber = { studentId, adminId, res, cleanup };
  subscribers.add(sub);

  req.on("close", cleanup);
  res.on("close", cleanup);
}

/** Broadcasts an immediate update event (< 10ms) to connected student streams within the target tenant. */
export function emitStudentEvent(kind: LiveEventKind, opts?: { testId?: string; studentId?: string; adminId?: string }) {
  if (subscribers.size === 0) return;
  const payload: LiveEventPayload = {
    id: nextEventId++,
    kind,
    ...(opts?.testId ? { testId: opts.testId } : {}),
    at: Date.now(),
  };
  const frame = `id: ${payload.id}\nevent: update\ndata: ${JSON.stringify(payload)}\n\n`;
  for (const sub of [...subscribers]) {
    if (!matchesSubscriber(sub.studentId, opts?.studentId, sub.adminId, opts?.adminId)) continue;
    try {
      sub.res.write(frame);
    } catch {
      sub.cleanup();
    }
  }
}
