import { describe, expect, it } from "vitest";
import { eventBatchSchema, eventSchema, isViolationEvent, MAX_TAB_WARNINGS, summarizeEvents } from "../../src/lib/attempt-events";

describe("attempt events", () => {
  it("accepts known event types only", () => {
    expect(eventSchema.safeParse({ type: "TAB_HIDDEN" }).success).toBe(true);
    expect(eventSchema.safeParse({ type: "DUPLICATE_TAB" }).success).toBe(true);
    expect(eventSchema.safeParse({ type: "HACK" }).success).toBe(false);
  });
  it("accepts both single and batched events and rejects empty or oversized batches", () => {
    expect(eventBatchSchema.safeParse({ type: "WINDOW_BLUR" }).success).toBe(true);
    expect(eventBatchSchema.safeParse({ events: [{ type: "TAB_HIDDEN" }, { type: "TAB_VISIBLE" }] }).success).toBe(true);
    expect(eventBatchSchema.safeParse({ events: [] }).success).toBe(false);
    expect(eventBatchSchema.safeParse({ events: Array(51).fill({ type: "TAB_HIDDEN" }) }).success).toBe(false);
  });
  it("rejects unknown keys", () => {
    expect(eventSchema.safeParse({ type: "WINDOW_BLUR", extra: 1 }).success).toBe(false);
  });
  it("classifies violation events and defines 3 warnings", () => {
    expect(MAX_TAB_WARNINGS).toBe(3);
    expect(isViolationEvent("TAB_HIDDEN")).toBe(true);
    expect(isViolationEvent("WINDOW_BLUR")).toBe(true);
    expect(isViolationEvent("FULLSCREEN_EXIT")).toBe(true);
    expect(isViolationEvent("DUPLICATE_TAB")).toBe(true);
    expect(isViolationEvent("TAB_VISIBLE")).toBe(false);
  });
  it("summarizes counts", () => {
    expect(summarizeEvents(["TAB_HIDDEN", "TAB_VISIBLE", "TAB_HIDDEN", "WINDOW_BLUR"])).toEqual({ tabSwitches: 2, blurs: 1, total: 4 });
    expect(summarizeEvents([])).toEqual({ tabSwitches: 0, blurs: 0, total: 0 });
  });
});
