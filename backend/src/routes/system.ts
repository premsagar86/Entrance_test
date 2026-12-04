import { timingSafeEqual } from "node:crypto";
import { Router } from "express";
import { db } from "../lib/db.js";
import { cleanupAttempts } from "../lib/cleanup.js";
import { route } from "../lib/http.js";

export const systemRouter = Router();

systemRouter.get(
  "/health",
  route(async (_req, res) => {
    try {
      await Promise.race([
        db.$queryRaw`SELECT 1`,
        new Promise((_, reject) => setTimeout(() => reject(new Error("db timeout")), 3000)),
      ]);
      return res.json({ status: "ok" });
    } catch {
      return res.status(503).json({ status: "degraded" });
    }
  }),
);

systemRouter.get("/time", (_req, res) => {
  res.setHeader("Cache-Control", "no-store");
  res.json({ serverNow: Date.now() });
});

function authorizedCron(authHeader: string | undefined): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const got = Buffer.from(authHeader ?? "");
  const want = Buffer.from(`Bearer ${secret}`);
  return got.length === want.length && timingSafeEqual(got, want);
}

systemRouter.get(
  "/cron/cleanup",
  route(async (req, res) => {
    if (!authorizedCron(req.get("authorization"))) {
      return res.status(401).json({ error: "Unauthorized" });
    }
    try {
      const result = await cleanupAttempts();
      return res.status(result.failed === 0 ? 200 : 500).json({ ok: result.failed === 0, ...result });
    } catch (e) {
      console.error("cron cleanup failed", e);
      return res.status(500).json({ error: "Cleanup failed" });
    }
  }),
);
