import { Router } from "express";
import { z } from "zod";
import { db } from "../lib/db.js";
import { HttpError, assertSameOrigin, requireSuperAdmin } from "../lib/auth.js";
import { parseJson, parseParam, route } from "../lib/http.js";
import { audit } from "../lib/audit.js";
import { normalizePhone } from "../lib/phone.js";
import { hashPassword } from "../lib/crypto.js";
import { invalidateCollegesCache } from "../lib/batch-cache.js";
import { deleteStored } from "../lib/storage.js";
import { clearOptionCountsCache } from "../lib/question-cache.js";
import {
  generateInviteCode,
  loadAdminTestsSummary,
  loadSuperAdminDashboard,
  normalizeAdminSort,
  normalizeAdminStatus,
} from "../lib/super-admin.js";

export const superAdminRouter = Router();

const idSchema = z.string().min(1).max(40);
const inviteCodeField = z
  .string()
  .trim()
  .min(3)
  .max(24)
  .regex(/^[A-Za-z0-9_-]+$/, "Invite code may only contain letters, numbers, - and _");

const createAdminSchema = z.strictObject({
  name: z.string().trim().min(1).max(120),
  college: z.string().trim().min(1).max(160),
  email: z.email().max(254),
  phone: z.string().max(25).refine((p) => normalizePhone(p) !== null, "Phone must be 8-15 digits"),
  inviteCode: inviteCodeField.optional(),
});

const patchAdminSchema = z.strictObject({
  name: z.string().trim().min(1).max(120).optional(),
  college: z.string().trim().min(1).max(160).optional(),
  email: z.email().max(254).optional(),
  phone: z
    .string()
    .max(25)
    .refine((p) => normalizePhone(p) !== null, "Phone must be 8-15 digits")
    .optional(),
  inviteCode: inviteCodeField.optional(),
  isActive: z.boolean().optional(),
});

superAdminRouter.get(
  "/dashboard",
  route(async (req, res) => {
    await requireSuperAdmin(req);
    const q = String(req.query.q ?? "").slice(0, 100);
    const status = normalizeAdminStatus(req.query.status);
    const sort = normalizeAdminSort(req.query.sort);
    const data = await loadSuperAdminDashboard({ q, status, sort });
    return res.json(data);
  }),
);

superAdminRouter.get(
  "/admins/:id/tests",
  route(async (req, res) => {
    await requireSuperAdmin(req);
    const id = parseParam(idSchema, req.params.id);
    const data = await loadAdminTestsSummary(id);
    if (!data) throw new HttpError(404, "Not found");
    return res.json(data);
  }),
);

superAdminRouter.post(
  "/admins",
  route(async (req, res) => {
    assertSameOrigin(req);
    const actor = await requireSuperAdmin(req);
    const b = parseJson(req, createAdminSchema);
    const email = b.email.trim().toLowerCase();
    const phone = normalizePhone(b.phone)!;
    const college = b.college.trim();
    const inviteCode = (b.inviteCode?.trim() || generateInviteCode(college)).toUpperCase();
    const passwordHash = await hashPassword(phone);

    try {
      const created = await db.admin.create({
        data: {
          name: b.name.trim(),
          college,
          email,
          phone,
          passwordHash,
          inviteCode,
          role: "ADMIN",
          isActive: true,
        },
        select: { id: true, name: true, college: true, email: true, phone: true, inviteCode: true },
      });
      invalidateCollegesCache();
      await audit(`superadmin:${actor.userId}`, "superadmin.admin_create", { targetAdminId: created.id, college });
      return res.status(201).json(created);
    } catch (e) {
      const err = e as { code?: string; meta?: { target?: string[] } };
      if (err.code === "P2002") {
        const target = (err.meta?.target ?? []).join(",").toLowerCase();
        if (target.includes("invite")) return res.status(409).json({ error: "Invite code is already in use." });
        return res.status(409).json({ error: "An admin with this email already exists." });
      }
      throw e;
    }
  }),
);

superAdminRouter.patch(
  "/admins/:id",
  route(async (req, res) => {
    assertSameOrigin(req);
    const actor = await requireSuperAdmin(req);
    const id = parseParam(idSchema, req.params.id);
    const b = parseJson(req, patchAdminSchema);

    const existing = await db.admin.findFirst({ where: { id, role: "ADMIN" }, select: { id: true } });
    if (!existing) throw new HttpError(404, "Not found");

    const phone = b.phone !== undefined ? normalizePhone(b.phone)! : undefined;
    const passwordHash = phone !== undefined ? await hashPassword(phone) : undefined;
    try {
      const updated = await db.$transaction(async (tx) => {
        const row = await tx.admin.update({
          where: { id },
          data: {
            ...(b.name !== undefined && { name: b.name.trim() }),
            ...(b.college !== undefined && { college: b.college.trim() }),
            ...(b.email !== undefined && { email: b.email.trim().toLowerCase() }),
            ...(phone !== undefined && { phone, passwordHash }),
            ...(b.inviteCode !== undefined && { inviteCode: b.inviteCode.trim().toUpperCase() }),
            ...(b.isActive !== undefined && { isActive: b.isActive }),
          },
          select: { id: true, name: true, college: true, email: true, phone: true, inviteCode: true, isActive: true },
        });
        if (b.isActive === false) {
          await tx.session.updateMany({
            where: { userType: "ADMIN", userId: id, revokedAt: null },
            data: { revokedAt: new Date() },
          });
        }
        return row;
      });
      invalidateCollegesCache();
      await audit(`superadmin:${actor.userId}`, "superadmin.admin_update", { targetAdminId: id, isActive: b.isActive });
      return res.json(updated);
    } catch (e) {
      const err = e as { code?: string; meta?: { target?: string[] } };
      if (err.code === "P2002") {
        const target = (err.meta?.target ?? []).join(",").toLowerCase();
        if (target.includes("invite")) return res.status(409).json({ error: "Invite code already in use." });
        return res.status(409).json({ error: "Email already in use." });
      }
      throw e;
    }
  }),
);

/** Permanently deletes a college admin and everything they own (students, tests, attempts, documents). */
superAdminRouter.delete(
  "/admins/:id",
  route(async (req, res) => {
    assertSameOrigin(req);
    const actor = await requireSuperAdmin(req);
    const id = parseParam(idSchema, req.params.id);

    const existing = await db.admin.findFirst({
      where: { id, role: "ADMIN" },
      select: { id: true, college: true, email: true },
    });
    if (!existing) throw new HttpError(404, "Not found");

    const docPaths = await db.$transaction(
      async (tx) => {
        const students = await tx.student.findMany({ where: { adminId: id }, select: { id: true } });
        const studentIds = students.map((s) => s.id);
        const docs = await tx.document.findMany({ where: { uploadedBy: id }, select: { path: true } });

        await tx.attempt.deleteMany({ where: { OR: [{ test: { adminId: id } }, { student: { adminId: id } }] } });
        await tx.test.deleteMany({ where: { adminId: id } }); // questions + assignments cascade
        await tx.student.deleteMany({ where: { adminId: id } });
        await tx.document.deleteMany({ where: { uploadedBy: id } });
        await tx.session.deleteMany({ where: { userType: "ADMIN", userId: id } });
        if (studentIds.length > 0) {
          await tx.session.deleteMany({ where: { userType: "STUDENT", userId: { in: studentIds } } });
        }
        await tx.admin.delete({ where: { id } }); // otp codes cascade
        return docs.map((d) => d.path);
      },
      { timeout: 60_000, maxWait: 10_000 },
    );

    for (const path of docPaths) await deleteStored(path).catch(() => {});
    clearOptionCountsCache();
    invalidateCollegesCache();
    await audit(`superadmin:${actor.userId}`, "superadmin.admin_delete", {
      targetAdminId: id,
      college: existing.college,
      email: existing.email,
    });
    return res.json({ ok: true });
  }),
);
