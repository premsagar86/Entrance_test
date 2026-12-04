import { Router, type Request } from "express";
import multer from "multer";
import { z } from "zod";
import { db } from "../lib/db.js";
import { HttpError, assertSameOrigin, requireAdmin } from "../lib/auth.js";
import { parseJson, parseParam, route } from "../lib/http.js";
import { hit } from "../lib/rate-limit.js";
import { audit } from "../lib/audit.js";
import { deleteStored, saveFile } from "../lib/storage.js";
import { MAX_UPLOAD_BYTES, MIME, UploadError, validateUpload } from "../lib/upload/validate.js";
import { ParseError, parseDocument } from "../lib/parsers/index.js";

export const adminDocumentsRouter = Router();

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_UPLOAD_BYTES } });
const idSchema = z.string().min(1).max(40);
const patchSchema = z.strictObject({ filename: z.string().min(1).max(150) });

adminDocumentsRouter.get(
  "/",
  route(async (req, res) => {
    await requireAdmin(req);
    const items = await db.document.findMany({
      orderBy: { createdAt: "desc" },
      take: 100,
      select: { id: true, filename: true, status: true, createdAt: true, tests: { select: { id: true, status: true, _count: { select: { questions: true } } } } },
    });
    return res.json({ items });
  }),
);

adminDocumentsRouter.post(
  "/",
  route(async (req, _res, next) => {
    assertSameOrigin(req);
    const admin = await requireAdmin(req);
    const limit = await hit(`doc:upload:${admin.userId}`, { limit: 20, windowMs: 60 * 60_000 });
    if (!limit.allowed) throw new HttpError(429, "Too many uploads. Try again later.");

    const declared = Number(req.get("content-length") ?? 0);
    if (declared > MAX_UPLOAD_BYTES + 64 * 1024) throw new HttpError(413, "File is larger than 4 MB");
    (req as Request & { adminUserId?: string }).adminUserId = admin.userId;
    next();
  }),
  upload.single("file"),
  route(async (req, res) => {
    const adminUserId = (req as Request & { adminUserId?: string }).adminUserId ?? (await requireAdmin(req)).userId;
    if (!req.file) throw new HttpError(400, "No file provided");

    const filename = req.file.originalname.replace(/[^\w.\- ()]/g, "_").slice(0, 150) || "upload";
    const buf = req.file.buffer;

    let kind;
    try {
      kind = validateUpload(filename, buf);
    } catch (e) {
      if (e instanceof UploadError) throw new HttpError(400, e.message);
      throw e;
    }

    let key: string;
    try {
      key = await saveFile(buf, kind, { contentType: MIME[kind] });
    } catch (e) {
      console.error("document storage failed", e);
      throw new HttpError(503, "File storage is unavailable. Check your database or R2 settings and try again.");
    }

    let doc: { id: string };
    try {
      doc = await db.document.create({
        data: { filename, path: key, mime: MIME[kind], status: "PARSING", uploadedBy: adminUserId },
        select: { id: true },
      });
    } catch (e) {
      await deleteStored(key).catch(() => {});
      throw e;
    }

    try {
      const { questions, method } = await parseDocument(kind, buf);
      const title = filename.replace(/\.[^.]+$/, "").slice(0, 200) || "Untitled test";
      const test = await db.$transaction(async (tx) => {
        const t = await tx.test.create({
          data: { title, durationMin: 60, documentId: doc.id },
          select: { id: true },
        });
        await tx.question.createMany({
          data: questions.map((q, i) => ({
            testId: t.id,
            text: q.text,
            options: q.options,
            correctOption: q.correctOption,
            order: i + 1,
            explanation: q.explanation,
            confidence: q.confidence,
          })),
        });
        await tx.document.update({ where: { id: doc.id }, data: { status: "PARSED" } });
        return t;
      });
      const missingKeys = questions.filter((q) => q.correctOption === null).length;
      const lowConfidence = questions.filter((q) => q.confidence < 0.6).length;
      await audit(`admin:${adminUserId}`, "document.upload", { documentId: doc.id, kind, method, questions: questions.length });
      return res.status(201).json({ documentId: doc.id, testId: test.id, method, questions: questions.length, missingKeys, lowConfidence });
    } catch (e) {
      await db.document.update({ where: { id: doc.id }, data: { status: "FAILED" } });
      await audit(`admin:${adminUserId}`, "document.parse_failed", { documentId: doc.id, kind });
      if (e instanceof ParseError) {
        return res.status(422).json({ error: e.message, documentId: doc.id });
      }
      console.error("parse failed", e);
      return res.status(422).json({ error: "Could not read this document.", documentId: doc.id });
    }
  }),
);

adminDocumentsRouter.get(
  "/:id",
  route(async (req, res) => {
    await requireAdmin(req);
    const id = parseParam(idSchema, req.params.id);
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
    if (!doc) return res.status(404).json({ error: "Not found" });
    return res.json(doc);
  }),
);

adminDocumentsRouter.patch(
  "/:id",
  route(async (req, res) => {
    const admin = await requireAdmin(req);
    const id = parseParam(idSchema, req.params.id);
    const b = parseJson(req, patchSchema);
    const filename = b.filename.replace(/[^\w.\- ()]/g, "_").slice(0, 150) || "document";
    try {
      await db.document.update({ where: { id }, data: { filename } });
    } catch (e) {
      if ((e as { code?: string }).code === "P2025") return res.status(404).json({ error: "Not found" });
      throw e;
    }
    await audit(`admin:${admin.userId}`, "document.update", { id });
    return res.json({ ok: true });
  }),
);

adminDocumentsRouter.delete(
  "/:id",
  route(async (req, res) => {
    assertSameOrigin(req);
    const admin = await requireAdmin(req);
    const id = parseParam(idSchema, req.params.id);
    const doc = await db.document.findUnique({ where: { id }, select: { id: true, path: true } });
    if (!doc) return res.status(404).json({ error: "Not found" });
    await db.$transaction(async (tx) => {
      await tx.test.updateMany({ where: { documentId: id }, data: { documentId: null } });
      await tx.document.delete({ where: { id } });
    });
    await deleteStored(doc.path).catch(() => {});
    await audit(`admin:${admin.userId}`, "document.delete", { id });
    return res.json({ ok: true });
  }),
);
