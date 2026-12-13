import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { matchesPerformanceBand, normalizePerformanceBand } from "../src/lib/performance-bands.js";
import { normalizeStudentSort } from "../src/lib/student-performance.js";

describe("admin student performance bands", () => {
  it("normalizes band and sort query parameters safely", () => {
    assert.equal(normalizePerformanceBand("lt40"), "lt40");
    assert.equal(normalizePerformanceBand("40to75"), "40to75");
    assert.equal(normalizePerformanceBand("gt75"), "gt75");
    assert.equal(normalizePerformanceBand("100"), "100");
    assert.equal(normalizePerformanceBand("none"), "none");
    assert.equal(normalizePerformanceBand("unexpected"), "all");

    assert.equal(normalizeStudentSort("avgDesc"), "avgDesc");
    assert.equal(normalizeStudentSort("unknown"), "recent");
  });

  it("classifies percentage boundary values without gaps", () => {
    assert.equal(matchesPerformanceBand(0, "lt40"), true);
    assert.equal(matchesPerformanceBand(39.9, "lt40"), true);
    assert.equal(matchesPerformanceBand(40, "lt40"), false);

    assert.equal(matchesPerformanceBand(40, "40to75"), true);
    assert.equal(matchesPerformanceBand(75, "40to75"), true);
    assert.equal(matchesPerformanceBand(75.1, "40to75"), false);

    assert.equal(matchesPerformanceBand(75, "gt75"), false);
    assert.equal(matchesPerformanceBand(75.1, "gt75"), true);
    assert.equal(matchesPerformanceBand(100, "gt75"), true);

    assert.equal(matchesPerformanceBand(99.9, "100"), false);
    assert.equal(matchesPerformanceBand(100, "100"), true);

    assert.equal(matchesPerformanceBand(null, "none"), true);
    assert.equal(matchesPerformanceBand(0, "none"), false);
    assert.equal(matchesPerformanceBand(null, "lt40"), false);
  });
});
