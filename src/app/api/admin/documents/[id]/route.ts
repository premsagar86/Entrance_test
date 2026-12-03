import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { assertSameOrigin, handleError, requireAdmin } from "@/lib/auth";
import { parseJson, parseParam } from "@/lib/http";
import { deleteStored } from "@/lib/storage";
import { audit } from "@/lib/audit";

export const dynamic = "force-dynamic";

const idSchema = z.string().min(1).max(40);
const patchSchema = z.strictObject({
  filename: z.string().min(1).max(150),
});

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    await requireAdmin();
    const id = parseParam(idSchema, (await params).id);
    const doc = await db.document.findUnique({
      where: { id },
      select: {
        id: true,
        filename: true,
        status: true,
        createdAt: true,
        tests: { select: { id: true, status: true, _count: { select: { questions: true } } } },
      },
    });
    if (!doc) return NextResponse.json({ error: "Not found" }, { status: 404 });
    return NextResponse.json(doc);
  } catch (e) {
    return handleError(e);
  }
}

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const admin = await requireAdmin();
    const id = parseParam(idSchema, (await params).id);
    const b = await parseJson(req, patchSchema);
    const filename = b.filename.replace(/[^\w.\- ()]/g, "_").slice(0, 150) || "document";
    await db.document.update({ where: { id }, data: { filename } });
    await audit(`admin:${admin.userId}`, "document.update", { id });
    return NextResponse.json({ ok: true });
  } catch (e) {
    if ((e as { code?: string }).code === "P2025") return NextResponse.json({ error: "Not found" }, { status: 404 });
    return handleError(e);
  }
}

export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    assertSameOrigin(req);
    const admin = await requireAdmin();
    const id = parseParam(idSchema, (await params).id);
    const doc = await db.document.findUnique({ where: { id }, select: { id: true, path: true } });
    if (!doc) return NextResponse.json({ error: "Not found" }, { status: 404 });
    await db.$transaction(async (tx) => {
      await tx.test.updateMany({ where: { documentId: id }, data: { documentId: null } });
      await tx.document.delete({ where: { id } });
    });
    await deleteStored(doc.path).catch(() => {});
    await audit(`admin:${admin.userId}`, "document.delete", { id });
    return NextResponse.json({ ok: true });
  } catch (e) {
    return handleError(e);
  }
}
