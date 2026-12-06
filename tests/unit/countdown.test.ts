import { describe, expect, it } from "vitest";
import { countdownTone, effectiveTestMs, formatCountdown } from "../../src/lib/countdown";

describe("countdown helpers", () => {
  it("formats seconds, minutes, hours, and days cleanly", () => {
    expect(formatCountdown(0)).toBe("00:00");
    expect(formatCountdown(-500)).toBe("00:00");
    expect(formatCountdown(59_100)).toBe("01:00");
    expect(formatCountdown(5 * 60_000 + 9_000)).toBe("05:09");
    expect(formatCountdown(3_661_000)).toBe("1:01:01");
    expect(formatCountdown(26 * 3_600_000 + 5_000)).toBe("1d 02:00:05");
  });

  it("classifies urgency tones by threshold", () => {
    expect(countdownTone(5 * 60_000)).toBe("critical");
    expect(countdownTone(10 * 60_000)).toBe("warning");
    expect(countdownTone(15 * 60_000)).toBe("warning");
    expect(countdownTone(16 * 60_000)).toBe("normal");
  });

  it("computes effective test timer from duration, endAt cap, and live expiresAt", () => {
    const now = 1_700_000_000_000;
    expect(effectiveTestMs({ durationMin: 60, state: "open" }, now)).toBe(3_600_000);
    expect(
      effectiveTestMs({ durationMin: 60, endAt: new Date(now + 15 * 60_000).toISOString(), state: "open" }, now),
    ).toBe(15 * 60_000);
    expect(
      effectiveTestMs({ durationMin: 60, endAt: new Date(now + 120 * 60_000).toISOString(), state: "open" }, now),
    ).toBe(60 * 60_000);
    expect(
      effectiveTestMs({ durationMin: 60, expiresAt: new Date(now + 42_000).toISOString(), state: "in_progress" }, now),
    ).toBe(42_000);
  });
});
