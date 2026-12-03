import { z } from "zod";
import { envInt } from "@/lib/env";

export const EVENT_TYPES = ["TAB_HIDDEN", "TAB_VISIBLE", "WINDOW_BLUR", "FULLSCREEN_EXIT"] as const;
export type EventType = (typeof EVENT_TYPES)[number];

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
