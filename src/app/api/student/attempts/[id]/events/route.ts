import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { db } from "@/lib/db";
import { envInt } from "@/lib/env";
import { HttpError, handleError, requireStudent } from "@/lib/auth";
import { parseJson, parseParam } from "@/lib/http";
import { memHit } from "@/lib/mem-limit";
import { GRACE_MS } from "@/lib/attempts";
import { loadAttemptLite } from "@/lib/student-access";
import { MAX_EVENTS_PER_ATTEMPT, eventBatchSchema } from "@/lib/attempt-events";

export const dynamic = "force-dynamic";

const EVENTS_RATE_LIMIT = envInt("EVENTS_RATE_LIMIT", 60, 10);

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { userId: studentId } = await requireStudent();
    const attemptId = parseParam(z.string().min(1).max(40), (await params).id);
    const body = await parseJson(req, eventBatchSchema, 8192);

    if (!memHit(`events:${studentId}`, EVENTS_RATE_LIMIT, 60_000)) throw new HttpError(429, "Too many events");

    const attempt = await loadAttemptLite(attemptId, studentId);
    if (attempt.status !== "IN_PROGRESS" || Date.now() > attempt.expiresAt.getTime() + GRACE_MS) {
      return NextResponse.json({ ok: true, ignored: true });
    }

    const types = "events" in body ? body.events.map((e) => e.type) : [body.type];
    const values = Prisma.join(types.map((t) => Prisma.sql`(${t})`));

    // One statement: insert batch up to the per-attempt cap.
    await db.$executeRaw`
      INSERT INTO attempt_events (id, attempt_id, type, at)
      SELECT gen_random_uuid()::text, ${attemptId}::text, v.t::text, now()
      FROM (VALUES ${values}) AS v(t)
      LIMIT GREATEST(0, ${MAX_EVENTS_PER_ATTEMPT}::int - (SELECT count(*)::int FROM attempt_events WHERE attempt_id = ${attemptId}::text))`;
    return NextResponse.json({ ok: true });
  } catch (e) {
    return handleError(e);
  }
}
