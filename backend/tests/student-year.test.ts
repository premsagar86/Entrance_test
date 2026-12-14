import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { formatAcademicYear, parseAcademicYear, parseYearFilter } from "../src/lib/year.js";
import { parseStudentImportCsv } from "../src/lib/student-import.js";

describe("academic year helpers", () => {
  it("parses numeric, ordinal, and word representations of study years", () => {
    assert.equal(parseAcademicYear(1), 1);
    assert.equal(parseAcademicYear("2"), 2);
    assert.equal(parseAcademicYear("3rd Year"), 3);
    assert.equal(parseAcademicYear("fourth"), 4);
    assert.equal(parseAcademicYear("IV"), 4);
    assert.equal(parseAcademicYear(""), null);
    assert.equal(parseAcademicYear("5"), null);
    assert.equal(parseAcademicYear("0"), null);
  });

  it("parses query filters including unassigned", () => {
    assert.equal(parseYearFilter("1"), 1);
    assert.equal(parseYearFilter("2nd"), 2);
    assert.equal(parseYearFilter("unassigned"), "unassigned");
    assert.equal(parseYearFilter("all"), undefined);
    assert.equal(parseYearFilter("invalid"), undefined);
  });

  it("formats year labels consistently", () => {
    assert.equal(formatAcademicYear(1), "1st Year");
    assert.equal(formatAcademicYear(4), "4th Year");
    assert.equal(formatAcademicYear(null), "Unassigned");
  });
});

describe("student CSV import year parsing", () => {
  const pepper = "unit-test-pepper-secret";

  it("parses optional year values alongside batch and rejects invalid years", () => {
    const csv = [
      "email,name,rollNo,year,batch",
      "a@example.com,Asha,R001,1,CSE-A",
      "b@example.com,Bala,R002,2nd Year,CSE-B1",
      "c@example.com,Charan,R003,,CSE-C1",
      "d@example.com,Deepak,R004,5th,CSE-D1",
    ].join("\n");

    const parsed = parseStudentImportCsv(csv, pepper);
    assert.equal(parsed.valid.length, 3);
    assert.equal(parsed.valid[0].year, 1);
    assert.equal(parsed.valid[0].batch, "CSE-A");
    assert.equal(parsed.valid[1].year, 2);
    assert.equal(parsed.valid[2].year, null);

    assert.equal(parsed.errors.length, 1);
    assert.equal(parsed.errors[0].row, 5);
    assert.match(parsed.errors[0].error, /Year must be/i);
  });
});
