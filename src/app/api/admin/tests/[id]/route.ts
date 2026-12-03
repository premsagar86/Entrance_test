import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { assertSameOrigin, handleError, requireAdmin } from "@/lib/auth";
import { parseJson, parseParam } from "@/lib/http";
import { audit } from "@/lib/audit";
import { deleteTestCascade, syncTestTotalMarks } from "@/lib/admin-tests";

export const dynamic = "force-dynamic";

const idSchema = z.string().min(1).max(40);
const patchSchema = z.strictObject({
  title: z.string().min(1).max(200).optional(),
  durationMin: z.number().int().min(1).max(600).optional(),
  negativeMarking: z.number().min(0).max(1).optional(),
  startAt: z.iso.datetime().nullable().optional(),
  endAt: z.iso.datetime().nullable().optional(),
  holdResults: z.boolean().optional(),
  showAnswers: z.boolean().optional(),
  status: z.enum(["DRAFT", "PUBLISHED", "CLOSED"]).optional(),
});

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    await requireAdmin();
    const id = parseParam(idSchema, (await params).id);
    const test = await db.test.findUnique({
      where: { id },
      include: { _count: { select: { questions: true, assignments: true, attempts: true } } },
    });
    if (!test) return NextResponse.json({ error: "Not found" }, { status: 404 });
    return NextResponse.json(test);
  } catch (e) {
    return handleError(e);
  }
}

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const admin = await requireAdmin();
    const id = parseParam(idSchema, (await params).id);
    const b = await parseJson(req, patchSchema);
    const existing = await db.test.findUnique({ where: { id }, select: { startAt: true, endAt: true } });
    if (!existing) return NextResponse.json({ error: "Not found" }, { status: 404 });

    const start = b.startAt === undefined ? existing.startAt : b.startAt ? new Date(b.startAt) : null;
    const end = b.endAt === undefined ? existing.endAt : b.endAt ? new Date(b.endAt) : null;
    if (start && end && end <= start) {
      return NextResponse.json({ error: "End must be after start" }, { status: 400 });
    }

    await db.$transaction(async (tx) => {
      await tx.test.update({
        where: { id },
        data: {
          ...(b.title !== undefined && { title: b.title.trim() }),
          ...(b.durationMin !== undefined && { durationMin: b.durationMin }),
          ...(b.negativeMarking !== undefined && { negativeMarking: b.negativeMarking }),
          ...(b.holdResults !== undefined && { holdResults: b.holdResults }),
          ...(b.showAnswers !== undefined && { showAnswers: b.showAnswers }),
          ...(b.status !== undefined && { status: b.status }),
          ...(b.startAt !== undefined && { startAt: start }),
          ...(b.endAt !== undefined && { endAt: end }),
        },
      });
      if (b.status === "PUBLISHED") await syncTestTotalMarks(tx, id);
    });
    await audit(`admin:${admin.userId}`, "test.update", { id });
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
    const deleted = await deleteTestCascade(id);
    if (!deleted) return NextResponse.json({ error: "Not found" }, { status: 404 });
    await audit(`admin:${admin.userId}`, "test.delete", { id });
    return NextResponse.json({ ok: true });
  } catch (e) {
    return handleError(e);
  }
}
