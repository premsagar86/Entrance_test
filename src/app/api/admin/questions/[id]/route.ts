import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { assertSameOrigin, handleError, requireAdmin } from "@/lib/auth";
import { parseJson, parseParam } from "@/lib/http";
import { audit } from "@/lib/audit";
import { syncTestTotalMarks } from "@/lib/admin-tests";
import { clearOptionCountsCache } from "@/lib/question-cache";

export const dynamic = "force-dynamic";

const idSchema = z.string().min(1).max(40);
const patchSchema = z.strictObject({
  text: z.string().min(1).max(4000).optional(),
  options: z.array(z.string().min(1).max(500)).min(2).max(6).optional(),
  correctOption: z.number().int().min(0).max(5).nullable().optional(),
  marks: z.number().int().min(1).max(100).optional(),
  explanation: z.string().max(4000).nullable().optional(),
});

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const admin = await requireAdmin();
    const id = parseParam(idSchema, (await params).id);
    const b = await parseJson(req, patchSchema);
    const q = await db.question.findUnique({ where: { id } });
    if (!q) return NextResponse.json({ error: "Not found" }, { status: 404 });
    const optCount = (b.options ?? (q.options as unknown[])).length;
    const correct = b.correctOption === undefined ? q.correctOption : b.correctOption;
    if (correct !== null && correct >= optCount) {
      return NextResponse.json({ error: "Answer index out of range" }, { status: 400 });
    }
    await db.$transaction(async (tx) => {
      await tx.question.update({ where: { id }, data: b });
      if (b.marks !== undefined) await syncTestTotalMarks(tx, q.testId);
    });
    clearOptionCountsCache();
    await audit(`admin:${admin.userId}`, "question.update", { id });
    return NextResponse.json({ ok: true });
  } catch (e) {
    return handleError(e);
  }
}

export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    assertSameOrigin(req);
    const admin = await requireAdmin();
    const id = parseParam(idSchema, (await params).id);
    const q = await db.question.findUnique({ where: { id }, select: { id: true, testId: true } });
    if (!q) return NextResponse.json({ error: "Not found" }, { status: 404 });
    await db.$transaction(async (tx) => {
      await tx.question.delete({ where: { id } });
      await syncTestTotalMarks(tx, q.testId);
    });
    clearOptionCountsCache();
    await audit(`admin:${admin.userId}`, "question.delete", { id });
    return NextResponse.json({ ok: true });
  } catch (e) {
    return handleError(e);
  }
}
