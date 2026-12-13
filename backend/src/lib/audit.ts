import type { Prisma } from "@prisma/client";
import { db } from "./db.js";

interface PendingAudit {
  actor: string;
  action: string;
  meta?: Prisma.InputJsonValue;
}

const FLUSH_INTERVAL_MS = 250;
const BATCH_SIZE = 250;
const MAX_QUEUE = 10_000;

const queue: PendingAudit[] = [];
let flushTimer: NodeJS.Timeout | null = null;
let flushing = false;

async function drainOnce(): Promise<void> {
  if (flushing || queue.length === 0) return;
  flushing = true;
  try {
    while (queue.length > 0) {
      const batch = queue.splice(0, BATCH_SIZE);
      await db.auditLog.createMany({ data: batch });
    }
  } catch {
    console.error("audit write failed", queue.length);
  } finally {
    flushing = false;
  }
}

function scheduleFlush() {
  if (flushTimer) return;
  flushTimer = setTimeout(() => {
    flushTimer = null;
    void drainOnce();
  }, FLUSH_INTERVAL_MS);
  flushTimer.unref?.();
}

/** Never pass secrets or full PII in meta. Buffered in memory so high-concurrency auth never stalls on audit inserts. */
export async function audit(actor: string, action: string, meta?: Prisma.InputJsonValue) {
  if (queue.length >= MAX_QUEUE) {
    queue.shift();
  }
  queue.push(meta === undefined ? { actor, action } : { actor, action, meta });
  if (queue.length >= BATCH_SIZE) {
    void drainOnce();
  } else {
    scheduleFlush();
  }
}

export async function flushAuditLogs() {
  if (flushTimer) {
    clearTimeout(flushTimer);
    flushTimer = null;
  }
  await drainOnce();
}
