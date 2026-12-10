import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { matchesSubscriber } from "../src/lib/live-events.js";

describe("matchesSubscriber", () => {
  it("matches all subscribers for broadcast events and filters targeted student events", () => {
    assert.equal(matchesSubscriber("stu-1", undefined), true);
    assert.equal(matchesSubscriber("stu-2", undefined), true);
    assert.equal(matchesSubscriber("stu-1", "stu-1"), true);
    assert.equal(matchesSubscriber("stu-2", "stu-1"), false);
  });
});
