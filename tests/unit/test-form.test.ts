import { describe, expect, it } from "vitest";
import { getPublishReadiness, validateTestSettings } from "../../src/lib/test-form";

describe("test form helpers", () => {
  it("validates title, duration, negative marking, and schedule", () => {
    expect(
      validateTestSettings({
        title: "Demo Test",
        durationMin: "60",
        negativeMarking: "0.25",
        startAt: "2026-12-12T09:00",
        endAt: "2026-12-12T10:00",
      }),
    ).toEqual({});

    const errs = validateTestSettings({
      title: "   ",
      durationMin: "0",
      negativeMarking: "2",
      startAt: "2026-12-12T10:00",
      endAt: "2026-12-12T09:00",
    });
    expect(Object.keys(errs).sort()).toEqual(["durationMin", "endAt", "negativeMarking", "title"]);
  });

  it("computes publish readiness cleanly", () => {
    expect(getPublishReadiness({ questionCount: 0, missingKeyCount: 0, assignedCount: 10 })).toEqual({
      questionsReady: false,
      audienceReady: true,
      canPublish: false,
    });
    expect(getPublishReadiness({ questionCount: 10, missingKeyCount: 2, assignedCount: 0, willAutoAssign: true })).toEqual({
      questionsReady: false,
      audienceReady: true,
      canPublish: false,
    });
    expect(getPublishReadiness({ questionCount: 10, missingKeyCount: 0, assignedCount: 0, willAutoAssign: true })).toEqual({
      questionsReady: true,
      audienceReady: true,
      canPublish: true,
    });
  });
});
