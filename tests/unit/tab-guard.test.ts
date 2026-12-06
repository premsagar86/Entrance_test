import { describe, expect, it } from "vitest";
import { countOtherTabs } from "../../src/lib/tab-guard";

describe("countOtherTabs", () => {
  it("excludes self and counts active peer tabs", () => {
    const now = 10_000;
    const map = {
      "tab-self": { kind: "exam" as const, testId: "t1", ts: now },
      "tab-other-1": { kind: "portal" as const, ts: now - 500 },
      "tab-other-2": { kind: "exam" as const, testId: "t1", ts: now - 2500 },
    };

    expect(countOtherTabs(map, "tab-self", now)).toBe(2);
  });

  it("ignores stale tabs past the heartbeat timeout", () => {
    const now = 10_000;
    const map = {
      "tab-self": { kind: "exam" as const, ts: now },
      "tab-stale": { kind: "portal" as const, ts: now - 4000 },
      "tab-fresh": { kind: "portal" as const, ts: now - 1000 },
    };

    expect(countOtherTabs(map, "tab-self", now)).toBe(1);
  });

  it("returns 0 when no other active tabs exist", () => {
    const now = 10_000;
    expect(countOtherTabs({ "tab-self": { kind: "exam" as const, ts: now } }, "tab-self", now)).toBe(0);
    expect(countOtherTabs({}, "tab-self", now)).toBe(0);
  });
});
