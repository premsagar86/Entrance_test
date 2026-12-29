import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { hashDob } from "../src/lib/crypto.js";
import { parseStudentImportCsv } from "../src/lib/student-import.js";

const PEPPER = "p".repeat(32);

describe("backend student CSV import parser", () => {
  it("parses name, roll_no, dob, section without requiring email", () => {
    const csv = [
      "name,roll_no,dob,section",
      "Asha Verma,2024-001,18-04-2006,CSE-A",
      "Vikram Rao,2024-002,2006-07-09,CSE-B",
    ].join("\n");

    const res = parseStudentImportCsv(csv, PEPPER);
    assert.deepEqual(res.errors, []);
    assert.deepEqual(res.valid, [
      {
        email: null,
        name: "ASHA VERMA",
        rollNo: "2024-001",
        year: null,
        batch: "CSE-A",
        dobHash: hashDob("2006-04-18", PEPPER),
      },
      {
        email: null,
        name: "VIKRAM RAO",
        rollNo: "2024-002",
        year: null,
        batch: "CSE-B",
        dobHash: hashDob("2006-07-09", PEPPER),
      },
    ]);
  });

  it("supports optional year and email columns and rejects missing section/dob", () => {
    const csv = [
      "name,roll no,dob,section,year,email",
      "Neha Singh,2024-010,2005-12-01,IT-1,2nd Year,neha@example.com",
      "Bad Row,2024-011,,IT-1,2,",
      "Bad Year,2024-012,2005-12-01,IT-1,9,",
    ].join("\n");

    const res = parseStudentImportCsv(csv, PEPPER);
    assert.equal(res.valid.length, 1);
    assert.deepEqual(res.valid[0], {
      email: "neha@example.com",
      name: "NEHA SINGH",
      rollNo: "2024-010",
      year: 2,
      batch: "IT-1",
      dobHash: hashDob("2005-12-01", PEPPER),
    });
    assert.deepEqual(res.errors, [
      { row: 3, error: "DOB must be YYYY-MM-DD or DD-MM-YYYY" },
      { row: 4, error: "Year must be 1, 2, 3, or 4" },
    ]);
  });

  it("stores name, roll number and section in capitals", () => {
    const res = parseStudentImportCsv("name,roll_no,dob,section\nravi kumar,24981a05yr,2005-05-15,cse-c3", PEPPER);
    const row = res.valid[0];
    assert.deepEqual([row.name, row.rollNo, row.batch], ["RAVI KUMAR", "24981A05YR", "CSE-C3"]);
  });
});
