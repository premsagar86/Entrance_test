import { describe, expect, it } from "vitest";
import { bandBadgeTone, matchesPerformanceBand } from "@/lib/performance-bands";

describe("performance bands", () => {
  it("matches below 40%, 40%-75%, above 75%, 100%, and no tests cleanly", () => {
    expect(matchesPerformanceBand(39.9, "lt40")).toBe(true);
    expect(matchesPerformanceBand(40, "lt40")).toBe(false);
    expect(matchesPerformanceBand(40, "40to75")).toBe(true);
    expect(matchesPerformanceBand(75, "40to75")).toBe(true);
    expect(matchesPerformanceBand(75.1, "gt75")).toBe(true);
    expect(matchesPerformanceBand(100, "100")).toBe(true);
    expect(matchesPerformanceBand(99.9, "100")).toBe(false);
    expect(matchesPerformanceBand(null, "none")).toBe(true);
  });

  it("maps scores to expected badge tones", () => {
    expect(bandBadgeTone(null)).toBe("gray");
    expect(bandBadgeTone(25)).toBe("red");
    expect(bandBadgeTone(55)).toBe("amber");
    expect(bandBadgeTone(88)).toBe("blue");
    expect(bandBadgeTone(100)).toBe("green");
  });
});
