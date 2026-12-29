import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { hashPassword, verifyPassword } from "../src/lib/crypto.js";
import { clearMemLimits, memHit, memRetryAfterSec } from "../src/lib/mem-limit.js";
import { PRESET_BATCHES, mergePresetBatches } from "../src/lib/batches.js";
import { matchesClass } from "../src/lib/student-section.js";

describe("student password hashing & burst limiting", () => {
  it("hashes and verifies student passwords using salted scrypt", async () => {
    const hash = await hashPassword("SecretPass123!");
    assert.ok(hash.startsWith("scrypt$8192$8$1$"));
    assert.equal(await verifyPassword("SecretPass123!", hash), true);
    assert.equal(await verifyPassword("WrongPassword!", hash), false);
    assert.equal(await verifyPassword("SecretPass123!", "invalid-format"), false);
  });

  it("handles concurrent scrypt hashing cleanly through bounded queue", async () => {
    const hashes = await Promise.all(
      Array.from({ length: 24 }, (_, i) => hashPassword(`Passw0rd_${i}`)),
    );
    assert.equal(hashes.length, 24);
    const checks = await Promise.all(
      hashes.map((h, i) => verifyPassword(`Passw0rd_${i}`, h)),
    );
    assert.ok(checks.every(Boolean));
  });

  it("tracks failure rate limits in memory without touching Postgres", () => {
    clearMemLimits();
    const key = "stu:fail:user@example.edu";
    for (let i = 0; i < 4; i++) {
      assert.equal(memHit(key, 5, 60_000, 1000), true);
      assert.equal(memRetryAfterSec(key, 5, 1000), 0);
    }
    assert.equal(memHit(key, 5, 60_000, 1000), true);
    assert.ok(memRetryAfterSec(key, 5, 1000) >= 60);
    assert.equal(memHit(key, 5, 60_000, 1000), false);
  });

  it("includes all 13 preset CSE batches merged cleanly with custom batches", () => {
    assert.equal(PRESET_BATCHES.length, 13);
    const merged = mergePresetBatches(["ECE-A", "CSE-C3", "AIML-B"]);
    assert.deepEqual(merged.slice(0, 13), [...PRESET_BATCHES]);
    assert.deepEqual(merged.slice(13), ["AIML-B", "ECE-A"]);
  });
});

describe("student year and section sign-in", () => {
  const student = { year: 3, batch: "CSE-C3" };

  it("accepts the registered year and section", () => {
    assert.equal(matchesClass(student, 3, "CSE-C3"), true);
    assert.equal(matchesClass({ year: null, batch: "CSE-A" }, 2, "CSE-A"), true);
  });

  it("rejects another year or section, or a student without a section", () => {
    assert.equal(matchesClass(student, 2, "CSE-C3"), false);
    assert.equal(matchesClass(student, 3, "CSE-C2"), false);
    assert.equal(matchesClass({ year: 3, batch: null }, 3, "CSE-A"), false);
  });
});
