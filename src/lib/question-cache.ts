import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { envInt } from "@/lib/env";

/**
 * Per-test question caches, stored in memory for a short time so autosave and test start do not
 * each re-read the whole question list from the database during traffic spikes.
 * Per server instance, short TTL: a question edit is picked up within a minute.
 */
export type OptionCounts = Map<string, number>;

const TTL_MS = envInt("QUESTION_CACHE_TTL_MS", 60_000, 1000);
const MAX_ENTRIES = envInt("QUESTION_CACHE_MAX", 200, 10);
const stores: Map<string, { at: number; value: unknown }>[] = [];

type Loader<T> = (testId: string) => Promise<T>;

function cachedLoader<T>(defaultLoad: Loader<T>) {
  const store = new Map<string, { at: number; value: T }>();
  stores.push(store as Map<string, { at: number; value: unknown }>);
  return async (testId: string, load: Loader<T> = defaultLoad, now: number = Date.now()): Promise<T> => {
    const hit = store.get(testId);
    if (hit && now - hit.at < TTL_MS) return hit.value;
    const value = await load(testId);
    if (store.size >= MAX_ENTRIES) store.delete(store.keys().next().value as string);
    store.set(testId, { at: now, value });
    return value;
  };
}

export const getOptionCounts = cachedLoader<OptionCounts>(async (testId) => {
  const questions = await db.question.findMany({ where: { testId }, select: { id: true, options: true } });
  return new Map(questions.map((q) => [q.id, Array.isArray(q.options) ? q.options.length : 0]));
});

/** Question payload sent to a student at test start (never includes the correct answer). */
export interface StartQuestion {
  id: string;
  text: string;
  options: Prisma.JsonValue;
  marks: number;
}

/** Cached per instance for a short time, so hundreds of simultaneous starts do not each re-read every question. */
export const getStartQuestions = cachedLoader<StartQuestion[]>((testId) =>
  db.question.findMany({ where: { testId }, orderBy: { order: "asc" }, select: { id: true, text: true, options: true, marks: true } }),
);

export function clearOptionCountsCache() {
  for (const s of stores) s.clear();
}
