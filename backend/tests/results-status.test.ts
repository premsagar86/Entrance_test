import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { formatCsvResultStatus } from "../src/lib/results.js";

describe("formatCsvResultStatus", () => {
  it("reports tab-switch autosave, timeout autosave, and normal submit distinctly", () => {
    assert.equal(
      formatCsvResultStatus({ status: "SUBMITTED", terminationReason: "MAX_TAB_VIOLATIONS" }),
      "Auto-submitted (tab switches)",
    );
    assert.equal(
      formatCsvResultStatus({ status: "SUBMITTED", terminationReason: "TEST_STOPPED" }),
      "Stopped by admin",
    );
    assert.equal(
      formatCsvResultStatus({ status: "EXPIRED", terminationReason: "EXPIRED" }),
      "Auto-submitted (timeout)",
    );
    assert.equal(
      formatCsvResultStatus({ status: "EXPIRED", terminationReason: null }),
      "Auto-submitted (timeout)",
    );
    assert.equal(
      formatCsvResultStatus({ status: "SUBMITTED", terminationReason: "USER_SUBMIT" }),
      "Submitted",
    );
    assert.equal(
      formatCsvResultStatus({ status: "SUBMITTED", terminationReason: null }),
      "Submitted",
    );
  });
});
