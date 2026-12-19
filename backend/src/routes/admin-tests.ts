import { Router } from "express";
import type { Prisma } from "@prisma/client";
import multer from "multer";
import { z } from "zod";
import { db } from "../lib/db.js";
import { HttpError, assertSameOrigin, requireAdmin } from "../lib/auth.js";
import { parseJson, parseParam, readBodyText, route } from "../lib/http.js";
import { audit } from "../lib/audit.js";
import { deleteTestCascade, syncTestTotalMarks } from "../lib/admin-tests.js";
import { finalizeAttempt } from "../lib/attempts.js";
import { clearOptionCountsCache } from "../lib/question-cache.js";
import { formatCsvResultStatus, loadTestResults } from "../lib/results.js";
import { summarizeEvents } from "../lib/attempt-events.js";
import { csvCell } from "../lib/csv.js";
import { planAnswerKey } from "../lib/answer-key.js";
import { hit } from "../lib/rate-limit.js";
import { MAX_UPLOAD_BYTES, UploadError, validateUpload } from "../lib/upload/validate.js";
import { extractText } from "../lib/parsers/extract.js";
import { emitStudentEvent } from "../lib/live-events.js";
import { requireOwnedQuestion, requireOwnedTest } from "../lib/admin-scope.js";
import { parseYouTubeUrl } from "../lib/youtube.js";

export const adminTestsRouter = Router();

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_UPLOAD_BYTES } });
const idSchema = z.string().min(1).max(40);

const testCreateSchema = z
  .strictObject({
    title: z.string().min(1).max(200),
    durationMin: z.number().int().min(1).max(600),
    negativeMarking: z.number().min(0).max(1).optional(),
    startAt: z.iso.datetime().optional(),
    endAt: z.iso.datetime().optional(),
    holdResults: z.boolean().optional(),
    showAnswers: z.boolean().optional(),
    explanationUrl: z.string().max(500).nullable().optional(),
    tabSwitchGuard: z.boolean().optional(),
  })
  .refine((v) => !v.startAt || !v.endAt || new Date(v.endAt) > new Date(v.startAt), "End must be after start");

const testPatchSchema = z.strictObject({
  title: z.string().min(1).max(200).optional(),
  durationMin: z.number().int().min(1).max(600).optional(),
  negativeMarking: z.number().min(0).max(1).optional(),
  startAt: z.iso.datetime().nullable().optional(),
  endAt: z.iso.datetime().nullable().optional(),
  holdResults: z.boolean().optional(),
  showAnswers: z.boolean().optional(),
  explanationUrl: z.string().max(500).nullable().optional(),
  tabSwitchGuard: z.boolean().optional(),
  status: z.enum(["DRAFT", "PUBLISHED", "CLOSED"]).optional(),
});

const assignSchema = z.union([
  z.strictObject({ studentIds: z.array(z.string().max(40)).min(1).max(2000) }),
  z.strictObject({ batch: z.string().min(1).max(60), year: z.coerce.number().int().min(1).max(4).optional() }),
  z.strictObject({ batches: z.array(z.string().min(1).max(60)).min(1).max(100), year: z.coerce.number().int().min(1).max(4).optional() }),
  z.strictObject({ year: z.coerce.number().int().min(1).max(4) }),
  z.strictObject({ all: z.literal(true) }),
]);

const releaseSchema = z.strictObject({
  showAnswers: z.boolean().optional(),
});

const applyKeySchema = z.strictObject({
  entries: z.array(z.strictObject({ n: z.number().int().min(1).max(500), option: z.number().int().min(0).max(5) })).min(1).max(500),
});

const optionsField = z.array(z.string().min(1).max(500)).min(2).max(6);
const questionCreateSchema = z
  .strictObject({
    testId: z.string().min(1).max(40),
    text: z.string().min(1).max(4000),
    options: optionsField,
    correctOption: z.number().int().min(0).max(5).nullable().optional(),
    marks: z.number().int().min(1).max(100).optional(),
    explanation: z.string().max(4000).optional(),
  })
  .refine((v) => v.correctOption == null || v.correctOption < v.options.length, "Answer index out of range");

const questionPatchSchema = z.strictObject({
  text: z.string().min(1).max(4000).optional(),
  options: optionsField.optional(),
  correctOption: z.number().int().min(0).max(5).nullable().optional(),
  marks: z.number().int().min(1).max(100).optional(),
  explanation: z.string().max(4000).nullable().optional(),
});

adminTestsRouter.get(
  "/tests",
  route(async (req, res) => {
    const admin = await requireAdmin(req);
    const items = await db.test.findMany({
      where: { adminId: admin.userId },
      orderBy: { createdAt: "desc" },
      take: 200,
      include: { _count: { select: { questions: true, assignments: true, attempts: true } } },
    });
    return res.json({ items });
  }),
);

adminTestsRouter.post(
  "/tests",
  route(async (req, res) => {
    const admin = await requireAdmin(req);
    const b = parseJson(req, testCreateSchema);
    const parsedUrl = parseYouTubeUrl(b.explanationUrl);
    if (!parsedUrl.ok) throw new HttpError(400, "Enter a valid YouTube video link");
    const t = await db.test.create({
      data: {
        adminId: admin.userId,
        title: b.title.trim(),
        durationMin: b.durationMin,
        negativeMarking: b.negativeMarking ?? 0,
        startAt: b.startAt ? new Date(b.startAt) : null,
        endAt: b.endAt ? new Date(b.endAt) : null,
        holdResults: b.holdResults ?? false,
        showAnswers: b.showAnswers ?? false,
        explanationUrl: parsedUrl.url,
        tabSwitchGuard: b.tabSwitchGuard ?? true,
      },
      select: { id: true },
    });
    await audit(`admin:${admin.userId}`, "test.create", { id: t.id });
    return res.status(201).json({ id: t.id });
  }),
);

adminTestsRouter.get(
  "/tests/:id",
  route(async (req, res) => {
    const admin = await requireAdmin(req);
    const id = parseParam(idSchema, req.params.id);
    const test = await db.test.findFirst({
      where: { id, adminId: admin.userId },
      include: { _count: { select: { questions: true, assignments: true, attempts: true } } },
    });
    if (!test) return res.status(404).json({ error: "Not found" });
    return res.json(test);
  }),
);

adminTestsRouter.patch(
  "/tests/:id",
  route(async (req, res) => {
    const admin = await requireAdmin(req);
    const id = parseParam(idSchema, req.params.id);
    const b = parseJson(req, testPatchSchema);
    const existing = await requireOwnedTest(id, admin.userId);
    const parsedUrl = b.explanationUrl === undefined ? null : parseYouTubeUrl(b.explanationUrl);
    if (parsedUrl && !parsedUrl.ok) throw new HttpError(400, "Enter a valid YouTube video link");

    const start = b.startAt === undefined ? existing.startAt : b.startAt ? new Date(b.startAt) : null;
    const end = b.endAt === undefined ? existing.endAt : b.endAt ? new Date(b.endAt) : null;
    if (start && end && end <= start) return res.status(400).json({ error: "End must be after start" });

    await db.$transaction(async (tx) => {
      await tx.test.update({
        where: { id },
        data: {
          ...(b.title !== undefined && { title: b.title.trim() }),
          ...(b.durationMin !== undefined && { durationMin: b.durationMin }),
          ...(b.negativeMarking !== undefined && { negativeMarking: b.negativeMarking }),
          ...(b.holdResults !== undefined && { holdResults: b.holdResults }),
          ...(b.showAnswers !== undefined && { showAnswers: b.showAnswers }),
          ...(parsedUrl && parsedUrl.ok && { explanationUrl: parsedUrl.url }),
          ...(b.tabSwitchGuard !== undefined && { tabSwitchGuard: b.tabSwitchGuard }),
          ...(b.status !== undefined && { status: b.status }),
          ...(b.startAt !== undefined && { startAt: start }),
          ...(b.endAt !== undefined && { endAt: end }),
        },
      });
      if (b.status === "PUBLISHED") await syncTestTotalMarks(tx, id);
    });
    await audit(`admin:${admin.userId}`, "test.update", { id });
    emitStudentEvent("tests", { testId: id, adminId: admin.userId });
    if (b.holdResults !== undefined || b.showAnswers !== undefined || b.explanationUrl !== undefined || b.status !== undefined) {
      emitStudentEvent("results", { testId: id, adminId: admin.userId });
    }
    return res.json({ ok: true });
  }),
);

adminTestsRouter.delete(
  "/tests/:id",
  route(async (req, res) => {
    assertSameOrigin(req);
    const admin = await requireAdmin(req);
    const id = parseParam(idSchema, req.params.id);
    const deleted = await deleteTestCascade(id, admin.userId);
    if (!deleted) return res.status(404).json({ error: "Not found" });
    await audit(`admin:${admin.userId}`, "test.delete", { id });
    emitStudentEvent("tests", { testId: id, adminId: admin.userId });
    emitStudentEvent("results", { testId: id, adminId: admin.userId });
    return res.json({ ok: true });
  }),
);

adminTestsRouter.get(
  "/tests/:id/questions",
  route(async (req, res) => {
    const admin = await requireAdmin(req);
    const testId = parseParam(idSchema, req.params.id);
    await requireOwnedTest(testId, admin.userId);
    const items = await db.question.findMany({ where: { testId }, orderBy: { order: "asc" } });
    return res.json({ items });
  }),
);

adminTestsRouter.get(
  "/tests/:id/results",
  route(async (req, res) => {
    const admin = await requireAdmin(req);
    const id = parseParam(idSchema, req.params.id);
    const data = await loadTestResults(id, admin.userId);
    if (!data) return res.status(404).json({ error: "Not found" });
    return res.json(data);
  }),
);

adminTestsRouter.get(
  "/tests/:id/analytics",
  route(async (req, res) => {
    const admin = await requireAdmin(req);
    const id = parseParam(idSchema, req.params.id);
    const data = await loadTestResults(id, admin.userId);
    if (!data) return res.status(404).json({ error: "Not found" });

    const events = await db.attemptEvent.findMany({ where: { attempt: { testId: id } }, select: { attemptId: true, type: true } });
    const byAttempt = new Map<string, string[]>();
    for (const e of events) byAttempt.set(e.attemptId, [...(byAttempt.get(e.attemptId) ?? []), e.type]);
    const flagged = Array.from(byAttempt, ([attemptId, types]) => ({ attemptId, ...summarizeEvents(types) })).sort((a, b) => b.total - a.total);

    return res.json({
      test: data.test,
      stats: data.stats,
      distribution: data.distribution,
      questionStats: data.questionStats,
      integrity: flagged,
    });
  }),
);

adminTestsRouter.get(
  "/tests/:id/export",
  route(async (req, res) => {
    const admin = await requireAdmin(req);
    const id = parseParam(idSchema, req.params.id);
    const data = await loadTestResults(id, admin.userId);
    if (!data) return res.status(404).json({ error: "Not found" });

    const header = ["Rank", "Name", "Email", "Roll No", "Batch", "Score", "Total", "Percentage", "Correct", "Wrong", "Skipped", "Status", "Submitted at", "Time taken (min)"];
    const lines = [header.join(",")];
    for (const r of data.rows) {
      lines.push(
        [r.rank, r.name, r.email, r.rollNo, r.batch, r.score, r.totalMarks, r.percentage, r.correct, r.wrong, r.skipped, formatCsvResultStatus(r), r.submittedAt, r.timeTakenSec === null ? "" : (r.timeTakenSec / 60).toFixed(1)]
          .map(csvCell)
          .join(","),
      );
    }
    for (const p of data.notStarted) {
      lines.push(["", p.name, p.email, p.rollNo, p.batch, "", "", "", "", "", "", "Not attempted", "", ""].map(csvCell).join(","));
    }

    await audit(`admin:${admin.userId}`, "results.export", { testId: id, rows: data.rows.length });
    const safeName = data.test.title.replace(/[^\w\- ]/g, "").trim().replace(/\s+/g, "-").slice(0, 60) || "results";
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="${safeName}-results.csv"`);
    res.setHeader("Cache-Control", "no-store");
    return res.send("\uFEFF" + lines.join("\r\n"));
  }),
);

adminTestsRouter.post(
  "/tests/:id/assign",
  route(async (req, res) => {
    const admin = await requireAdmin(req);
    const testId = parseParam(idSchema, req.params.id);
    const b = parseJson(req, assignSchema, 256 * 1024);
    await requireOwnedTest(testId, admin.userId);
    const scope: Prisma.StudentWhereInput =
      "studentIds" in b
        ? { id: { in: b.studentIds } }
        : "batches" in b
          ? { batch: { in: b.batches }, ...(b.year != null ? { year: b.year } : {}) }
          : "batch" in b
            ? { batch: b.batch, ...(b.year != null ? { year: b.year } : {}) }
            : "year" in b
              ? { year: b.year }
              : {};
    const students = await db.student.findMany({ where: { adminId: admin.userId, ...scope }, select: { id: true } });
    const ruleUpdate =
      "all" in b
        ? { assignAll: true, assignBatches: [] as string[], assignYear: null }
        : "batches" in b
          ? { assignAll: false, assignBatches: b.batches, assignYear: b.year ?? null }
          : "batch" in b
            ? { assignAll: false, assignBatches: [b.batch], assignYear: b.year ?? null }
            : "year" in b
              ? { assignAll: true, assignBatches: [] as string[], assignYear: b.year }
              : null;
    const [r] = await Promise.all([
      db.testAssignment.createMany({
        data: students.map((s) => ({ testId, studentId: s.id })),
        skipDuplicates: true,
      }),
      ...(ruleUpdate ? [db.test.update({ where: { id: testId }, data: ruleUpdate })] : []),
    ]);
    await audit(`admin:${admin.userId}`, "test.assign", { testId, added: r.count });
    emitStudentEvent("tests", { testId, adminId: admin.userId });
    return res.json({ assigned: r.count, matched: students.length });
  }),
);

adminTestsRouter.post(
  "/tests/:id/publish",
  route(async (req, res) => {
    assertSameOrigin(req);
    const admin = await requireAdmin(req);
    const id = parseParam(idSchema, req.params.id);
    const test = await db.test.findFirst({ where: { id, adminId: admin.userId }, include: { questions: true } });
    if (!test) return res.status(404).json({ error: "Not found" });
    if (test.status !== "DRAFT") return res.status(409).json({ error: "Already published" });
    if (test.questions.length === 0) return res.status(422).json({ error: "Add at least one question" });

    const missing = test.questions
      .filter((q) => {
        const n = Array.isArray(q.options) ? q.options.length : 0;
        return q.correctOption === null || q.correctOption < 0 || q.correctOption >= n;
      })
      .map((q) => q.order);
    if (missing.length) {
      return res.status(422).json({ error: "Questions without a valid answer key", questionOrders: missing });
    }

    const totalMarks = test.questions.reduce((s, q) => s + q.marks, 0);
    await db.test.update({ where: { id }, data: { status: "PUBLISHED", totalMarks } });
    await audit(`admin:${admin.userId}`, "test.publish", { id, totalMarks });
    emitStudentEvent("tests", { testId: id, adminId: admin.userId });
    return res.json({ ok: true, totalMarks });
  }),
);

adminTestsRouter.post(
  "/tests/:id/release",
  route(async (req, res) => {
    assertSameOrigin(req);
    const admin = await requireAdmin(req);
    const id = parseParam(idSchema, req.params.id);
    const rawText = readBodyText(req, 4096).trim();
    const parsed = rawText ? parseJson(req, releaseSchema, 4096) : {};
    const showAnswers = parsed.showAnswers ?? true;
    const t = await requireOwnedTest(id, admin.userId);
    if (t.status === "DRAFT") return res.status(409).json({ error: "Publish the test first" });
    await db.test.update({ where: { id }, data: { resultsReleasedAt: new Date(), showAnswers } });
    await audit(`admin:${admin.userId}`, "test.release", { id, showAnswers });
    emitStudentEvent("results", { testId: id, adminId: admin.userId });
    emitStudentEvent("tests", { testId: id, adminId: admin.userId });
    return res.json({ ok: true, showAnswers });
  }),
);

adminTestsRouter.post(
  "/tests/:id/stop",
  route(async (req, res) => {
    assertSameOrigin(req);
    const admin = await requireAdmin(req);
    const id = parseParam(idSchema, req.params.id);
    const t = await requireOwnedTest(id, admin.userId);
    if (t.status === "DRAFT") return res.status(409).json({ error: "Publish the test first" });

    await db.test.update({ where: { id }, data: { status: "CLOSED" } });
    const inProgress = await db.attempt.findMany({
      where: { testId: id, status: "IN_PROGRESS" },
      select: { id: true },
    });
    for (const a of inProgress) {
      await finalizeAttempt(a.id, "SUBMITTED", {
        terminationReason: "TEST_STOPPED",
        auditAction: "attempt.admin_stop",
      });
    }

    await audit(`admin:${admin.userId}`, "test.stop", { id, stoppedAttempts: inProgress.length });
    emitStudentEvent("tests", { testId: id, adminId: admin.userId });
    emitStudentEvent("results", { testId: id, adminId: admin.userId });
    return res.json({ ok: true, stoppedAttempts: inProgress.length });
  }),
);

adminTestsRouter.put(
  "/tests/:id/answer-key",
  route(async (req, res) => {
    const admin = await requireAdmin(req);
    const testId = parseParam(idSchema, req.params.id);
    const { entries } = parseJson(req, applyKeySchema);
    const test = await db.test.findFirst({
      where: { id: testId, adminId: admin.userId },
      select: { questions: { orderBy: { order: "asc" }, select: { id: true, options: true, correctOption: true } } },
    });
    if (!test) throw new HttpError(404, "Test not found");

    const plan = planAnswerKey(entries, test.questions.map((q) => ({ options: q.options as unknown[], correctOption: q.correctOption })));
    if (plan.assign.length > 0) {
      await db.$transaction(plan.assign.map((a) => db.question.update({ where: { id: test.questions[a.n - 1].id }, data: { correctOption: a.option } })));
    }
    await audit(`admin:${admin.userId}`, "test.answer_key", { testId, applied: plan.assign.length });
    emitStudentEvent("tests", { testId, adminId: admin.userId });
    emitStudentEvent("results", { testId, adminId: admin.userId });
    return res.json({
      applied: plan.assign.length,
      invalidOption: plan.invalidOption.map((x) => x.n),
      unknownQuestion: plan.unknownQuestion,
      missing: plan.missing,
    });
  }),
);

adminTestsRouter.post(
  "/tests/:id/answer-key",
  route(async (req, _res, next) => {
    assertSameOrigin(req);
    const admin = await requireAdmin(req);
    const testId = parseParam(idSchema, req.params.id);
    await requireOwnedTest(testId, admin.userId);

    const limit = await hit(`doc:key:${admin.userId}`, { limit: 30, windowMs: 60 * 60_000 });
    if (!limit.allowed) throw new HttpError(429, "Too many uploads. Try again later.");

    const declared = Number(req.get("content-length") ?? 0);
    if (declared > MAX_UPLOAD_BYTES + 64 * 1024) throw new HttpError(413, "File is larger than 4 MB");
    next();
  }),
  upload.single("file"),
  route(async (req, res) => {
    if (!req.file) throw new HttpError(400, "No file provided");
    const buf = req.file.buffer;
    let kind;
    try {
      kind = validateUpload(req.file.originalname.replace(/[^\w.\- ()]/g, "_").slice(0, 150) || "upload", buf);
    } catch (e) {
      if (e instanceof UploadError) throw new HttpError(400, e.message);
      throw e;
    }
    const text = await extractText(kind, buf);
    if (text === null) throw new HttpError(400, "Images can't be read here. Upload a PDF, Word, Excel, CSV or text file.");
    return res.json({ text: text.slice(0, 20_000) });
  }),
);

adminTestsRouter.post(
  "/questions",
  route(async (req, res) => {
    const admin = await requireAdmin(req);
    const b = parseJson(req, questionCreateSchema);
    await requireOwnedTest(b.testId, admin.userId);

    const q = await db.$transaction(async (tx) => {
      const last = await tx.question.findFirst({ where: { testId: b.testId }, orderBy: { order: "desc" }, select: { order: true } });
      const created = await tx.question.create({
        data: {
          testId: b.testId,
          text: b.text,
          options: b.options,
          correctOption: b.correctOption ?? null,
          marks: b.marks ?? 1,
          explanation: b.explanation ?? null,
          order: (last?.order ?? 0) + 1,
        },
        select: { id: true },
      });
      await syncTestTotalMarks(tx, b.testId);
      return created;
    });
    clearOptionCountsCache();
    await audit(`admin:${admin.userId}`, "question.create", { id: q.id });
    emitStudentEvent("tests", { testId: b.testId, adminId: admin.userId });
    emitStudentEvent("results", { testId: b.testId, adminId: admin.userId });
    return res.status(201).json({ id: q.id });
  }),
);

adminTestsRouter.patch(
  "/questions/:id",
  route(async (req, res) => {
    const admin = await requireAdmin(req);
    const id = parseParam(idSchema, req.params.id);
    const b = parseJson(req, questionPatchSchema);
    const q = await requireOwnedQuestion(id, admin.userId);

    const optCount = (b.options ?? (q.options as unknown[])).length;
    const correct = b.correctOption === undefined ? q.correctOption : b.correctOption;
    if (correct !== null && correct >= optCount) {
      return res.status(400).json({ error: "Answer index out of range" });
    }
    await db.$transaction(async (tx) => {
      await tx.question.update({ where: { id }, data: b });
      if (b.marks !== undefined) await syncTestTotalMarks(tx, q.testId);
    });
    clearOptionCountsCache();
    await audit(`admin:${admin.userId}`, "question.update", { id });
    emitStudentEvent("tests", { testId: q.testId, adminId: admin.userId });
    emitStudentEvent("results", { testId: q.testId, adminId: admin.userId });
    return res.json({ ok: true });
  }),
);

adminTestsRouter.delete(
  "/questions/:id",
  route(async (req, res) => {
    assertSameOrigin(req);
    const admin = await requireAdmin(req);
    const id = parseParam(idSchema, req.params.id);
    const q = await requireOwnedQuestion(id, admin.userId);

    await db.$transaction(async (tx) => {
      await tx.question.delete({ where: { id } });
      await syncTestTotalMarks(tx, q.testId);
    });
    clearOptionCountsCache();
    await audit(`admin:${admin.userId}`, "question.delete", { id });
    emitStudentEvent("tests", { testId: q.testId, adminId: admin.userId });
    emitStudentEvent("results", { testId: q.testId, adminId: admin.userId });
    return res.json({ ok: true });
  }),
);
