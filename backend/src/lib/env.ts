import { z } from "zod";

const schema = z.object({
  DATABASE_URL: z.string().min(1),
  DIRECT_URL: z.string().min(1).optional(),
  SESSION_SECRET: z.string().min(32),
  DOB_PEPPER: z.string().min(32),
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
});

let cached: z.infer<typeof schema> | undefined;

/** Lazily validated so builds/typechecks do not require runtime secrets. */
export function env() {
  cached ??= schema.parse(process.env);
  return cached;
}

/** Reads an integer env setting with a safe fallback when unset or invalid. */
export function envInt(name: string, fallback: number, min = 0): number {
  const raw = process.env[name]?.trim();
  if (!raw) return fallback;
  const n = Number(raw);
  return Number.isFinite(n) && n >= min ? Math.floor(n) : fallback;
}

/** Reads a non-empty string env setting with a fallback default. */
export function envStr(name: string, fallback: string): string {
  return process.env[name]?.trim() || fallback;
}

export const AUTH_COOKIE_NAMES = {
  STUDENT: envStr("STUDENT_COOKIE_NAME", "at_student"),
  ADMIN: envStr("ADMIN_COOKIE_NAME", "at_admin"),
} as const;

/** Normalized set of allowed frontend origins (e.g. from ALLOWED_ORIGINS / FRONTEND_URL). */
export function allowedOrigins(): Set<string> {
  const raw = [process.env.ALLOWED_ORIGINS, process.env.FRONTEND_URL].filter(Boolean).join(",");
  const out = new Set<string>();
  for (const item of raw.split(",")) {
    const trimmed = item.trim();
    if (!trimmed) continue;
    try {
      out.add(new URL(trimmed).origin);
    } catch {
      // Ignore malformed env entries safely
    }
  }
  return out;
}
