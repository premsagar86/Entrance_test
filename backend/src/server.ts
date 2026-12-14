import "./lib/bootstrap.js";
import express, { type NextFunction, type Request, type Response } from "express";
import cookieParser from "cookie-parser";
import { allowedOrigins, envInt } from "./lib/env.js";
import { handleError } from "./lib/auth.js";
import { flushAuditLogs } from "./lib/audit.js";
import { systemRouter } from "./routes/system.js";
import { authRouter } from "./routes/auth.js";
import { studentRouter } from "./routes/student.js";
import { adminCoreRouter } from "./routes/admin-core.js";
import { adminTestsRouter } from "./routes/admin-tests.js";
import { adminDocumentsRouter } from "./routes/admin-documents.js";
import { superAdminRouter } from "./routes/super-admin.js";

const app = express();
app.disable("x-powered-by");
app.set("trust proxy", 1);

// Security headers & strict allowlist CORS on every backend API response.
app.use((req, res, next) => {
  res.setHeader("Content-Security-Policy", "default-src 'none'; frame-ancestors 'none'");
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "same-origin");

  const origin = req.get("origin");
  if (origin && allowedOrigins().has(origin)) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Vary", "Origin");
    res.setHeader("Access-Control-Allow-Credentials", "true");
    res.setHeader("Access-Control-Allow-Methods", "GET,POST,PUT,PATCH,DELETE,OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type, X-Requested-With, Authorization");
  }
  if (req.method === "OPTIONS") return res.status(204).end();
  next();
});

app.use(cookieParser());
app.use(
  express.raw({
    limit: "2mb",
    type: (req) => !(req.headers["content-type"] ?? "").toLowerCase().startsWith("multipart/form-data"),
  }),
);

// Backend endpoints mounted under /api/*
app.use("/api", systemRouter);
app.use("/api/auth", authRouter);
app.use("/api/student", studentRouter);
app.use("/api/admin", adminCoreRouter);
app.use("/api/admin", adminTestsRouter);
app.use("/api/admin/documents", adminDocumentsRouter);
app.use("/api/super-admin", superAdminRouter);

app.use("/api", (_req, res) => res.status(404).json({ error: "Not found" }));

app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  void _next;
  handleError(res, err);
});

const port = envInt("PORT", 4000, 1);
const host = process.env.HOST?.trim() || "0.0.0.0";
const keepAliveMs = envInt("KEEP_ALIVE_TIMEOUT_MS", 65_000, 5000);

const server = app.listen(port, host, () => {
  console.log(`[backend] listening on http://${host}:${port}`);
});

// Keep idle exam sockets alive across autosave/submit gaps (matches load-test tuning).
server.keepAliveTimeout = keepAliveMs;
server.headersTimeout = keepAliveMs + 1_000;

for (const sig of ["SIGTERM", "SIGINT"] as const) {
  process.on(sig, () => {
    void flushAuditLogs().finally(() => process.exit(0));
  });
}
