import { PrismaClient } from "@prisma/client";

function pooledDatabaseUrl(): string | undefined {
  const raw = process.env.DATABASE_URL?.trim();
  if (!raw) return undefined;
  try {
    const url = new URL(raw);
    const limit = process.env.DB_CONNECTION_LIMIT?.trim() || "30";
    const timeout = process.env.DB_POOL_TIMEOUT?.trim() || "20";
    const connectTimeout = process.env.DB_CONNECT_TIMEOUT?.trim() || "15";
    if (!url.searchParams.has("connection_limit")) url.searchParams.set("connection_limit", limit);
    if (!url.searchParams.has("pool_timeout")) url.searchParams.set("pool_timeout", timeout);
    if (!url.searchParams.has("connect_timeout")) url.searchParams.set("connect_timeout", connectTimeout);
    return url.toString();
  } catch {
    return raw;
  }
}

const g = globalThis as unknown as { prisma?: PrismaClient };
const datasourceUrl = pooledDatabaseUrl();

export const db = g.prisma ?? new PrismaClient(datasourceUrl ? { datasourceUrl } : undefined);
if (process.env.NODE_ENV !== "production") g.prisma = db;
