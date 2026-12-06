import { z } from "zod";
import { envInt } from "@/lib/env";

export const EVENT_TYPES = ["TAB_HIDDEN", "TAB_VISIBLE", "WINDOW_BLUR", "FULLSCREEN_EXIT", "DUPLICATE_TAB"] as const;
export type EventType = (typeof EVENT_TYPES)[number];

const VIOLATION_SET = new Set<string>(["TAB_HIDDEN", "WINDOW_BLUR", "FULLSCREEN_EXIT", "DUPLICATE_TAB"]);

export function isViolationEvent(type: string): boolean {
  return VIOLATION_SET.has(type);
}

/** Student receives 3 warnings; the 4th violation triggers automatic save & submit. */
export const MAX_TAB_WARNINGS = envInt("MAX_TAB_WARNINGS", 3, 1);

export const eventSchema = z.strictObject({ type: z.enum(EVENT_TYPES) });
export const eventBatchSchema = z.union([
  eventSchema,
  z.strictObject({ events: z.array(eventSchema).min(1).max(50) }),
]);

/** Max events stored per attempt, so a misbehaving client cannot fill the table. */
export const MAX_EVENTS_PER_ATTEMPT = envInt("MAX_EVENTS_PER_ATTEMPT", 200, 1);

export interface EventSummary {
  tabSwitches: number;
  blurs: number;
  total: number;
}

export function summarizeEvents(types: string[]): EventSummary {
  return {
    tabSwitches: types.filter((t) => t === "TAB_HIDDEN").length,
    blurs: types.filter((t) => t === "WINDOW_BLUR").length,
    total: types.length,
  };
}
