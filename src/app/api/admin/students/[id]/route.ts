import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { assertSameOrigin, handleError, requireAdmin } from "@/lib/auth";
import { parseJson, parseParam } from "@/lib/http";
import { MISSING_DOB_HASH, hashDob, parseImportDob } from "@/lib/crypto";
import { audit } from "@/lib/audit";

export const dynamic = "force-dynamic";

const idSchema = z.string().min(1).max(40);
const patchSchema = z.strictObject({
  email: z.email().max(254).optional(),
  name: z.string().min(1).max(120).optional(),
  rollNo: z.string().min(1).max(40).nullable().optional(),
  batch: z.string().max(60).nullable().optional(),
  dob: z.string().max(10).nullable().optional(),
});

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const admin = await requireAdmin();
    const id = parseParam(idSchema, (await params).id);
    const body = await parseJson(req, patchSchema);
    const existing = await db.student.findUnique({ where: { id }, select: { rollNo: true, dobHash: true } });
    if (!existing) return NextResponse.json({ error: "Not found" }, { status: 404 });

    const { dob, email, name, rollNo, batch } = body;
    const nextRollNo = rollNo === undefined ? existing.rollNo : rollNo?.trim() || null;
    const data: Record<string, unknown> = {
      ...(email !== undefined && { email: email.trim().toLowerCase() }),
      ...(name !== undefined && { name: name.trim() }),
      ...(rollNo !== undefined && { rollNo: nextRollNo }),
      ...(batch !== undefined && { batch: batch?.trim() || null }),
    };

    if (dob !== undefined) {
      if (dob === null || !dob.trim()) {
        if (!nextRollNo) return NextResponse.json({ error: "DOB cannot be cleared without a roll number" }, { status: 400 });
        data.dobHash = MISSING_DOB_HASH;
      } else {
        const n = parseImportDob(dob);
        if (!n) return NextResponse.json({ error: "DOB must be YYYY-MM-DD or DD-MM-YYYY" }, { status: 400 });
        data.dobHash = hashDob(n, env().DOB_PEPPER);
      }
    } else if (rollNo !== undefined && !nextRollNo && existing.dobHash === MISSING_DOB_HASH) {
      return NextResponse.json({ error: "Roll number cannot be cleared when DOB is missing" }, { status: 400 });
    }

    await db.student.update({ where: { id }, data });
    await audit(`admin:${admin.userId}`, "student.update", { id });
    return NextResponse.json({ ok: true });
  } catch (e) {
    if ((e as { code?: string }).code === "P2025") return NextResponse.json({ error: "Not found" }, { status: 404 });
    if ((e as { code?: string }).code === "P2002") return NextResponse.json({ error: "Email or roll number already exists" }, { status: 409 });
    return handleError(e);
  }
}

export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    assertSameOrigin(req);
    const admin = await requireAdmin();
    const id = parseParam(idSchema, (await params).id);
    const deleted = await db.$transaction(async (tx) => {
      const exists = await tx.student.findUnique({ where: { id }, select: { id: true } });
      if (!exists) return false;
      await tx.session.updateMany({ where: { userType: "STUDENT", userId: id }, data: { revokedAt: new Date() } });
      await tx.attempt.deleteMany({ where: { studentId: id } });
      await tx.student.delete({ where: { id } });
      return true;
    });
    if (!deleted) return NextResponse.json({ error: "Not found" }, { status: 404 });
    await audit(`admin:${admin.userId}`, "student.delete", { id });
    return NextResponse.json({ ok: true });
  } catch (e) {
    return handleError(e);
  }
}
