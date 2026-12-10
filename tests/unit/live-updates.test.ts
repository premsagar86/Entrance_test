import { describe, expect, it } from "vitest";
import { shouldHandleLiveEvent } from "../../src/lib/live-updates";

describe("shouldHandleLiveEvent", () => {
  it("matches watched event kinds and ignores unrelated or malformed kinds", () => {
    expect(shouldHandleLiveEvent("results", ["results"])).toBe(true);
    expect(shouldHandleLiveEvent("tests", ["tests", "results"])).toBe(true);
    expect(shouldHandleLiveEvent("profile", ["profile"])).toBe(true);
    expect(shouldHandleLiveEvent("tests", ["results"])).toBe(false);
    expect(shouldHandleLiveEvent(null, ["tests", "results"])).toBe(false);
    expect(shouldHandleLiveEvent(123, ["tests"])).toBe(false);
  });
});
