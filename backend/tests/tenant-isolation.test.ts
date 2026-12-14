import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { matchesSubscriber } from "../src/lib/live-events.js";
import { generateInviteCode, normalizeAdminSort, normalizeAdminStatus } from "../src/lib/super-admin.js";
import { PRESET_BATCHES, getPublicBatches } from "../src/lib/batch-cache.js";

describe("multi-admin tenant isolation & super-admin helpers", () => {
  it("isolates live SSE updates to students under the target adminId", () => {
    assert.equal(matchesSubscriber("stu-1", undefined, "adm-A", "adm-A"), true);
    assert.equal(matchesSubscriber("stu-2", undefined, "adm-B", "adm-A"), false);
    assert.equal(matchesSubscriber("stu-1", "stu-1", "adm-A", "adm-A"), true);
    assert.equal(matchesSubscriber("stu-2", "stu-1", "adm-A", "adm-A"), false);
  });

  it("generates uppercase invite codes and validates super-admin filters safely", () => {
    const code = generateInviteCode("Raghu Engineering College");
    assert.match(code, /^RAGH-[A-Z0-9]{4}$/);
    assert.equal(normalizeAdminSort("students"), "students");
    assert.equal(normalizeAdminSort("invalid"), "attempts");
    assert.equal(normalizeAdminStatus("suspended"), "suspended");
    assert.equal(normalizeAdminStatus("invalid"), "all");
  });

  it("returns preset batches safely when no adminId filter is provided", async () => {
    const items = await getPublicBatches(undefined);
    assert.deepEqual(items, [...PRESET_BATCHES]);
  });
});
