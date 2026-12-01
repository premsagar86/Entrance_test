import { describe, expect, it } from "vitest";
import { MISSING_DOB_HASH, hashDob } from "@/lib/crypto";
import { parseStudentImportCsv } from "@/lib/student-import";

const PEPPER = "p".repeat(32);

describe("student CSV import parser", () => {
  it("parses roll_number header, DD-MM-YYYY DOBs, and rows with missing DOB when rollNo is present", () => {
    const csv = [
      "roll_number,name,email,dob",
      "24981A0501,Aarav Reddy,aarav.reddy@example.com,13-10-2005",
      "24981A05YQ,Prakash Naidu,prakash.naidu@example.com,",
      "24981A05YR,Raghu Mehta,raghu.mehta@example.com,2005-05-15",
    ].join("\n");

    const res = parseStudentImportCsv(csv, PEPPER);
    expect(res.errors).toEqual([]);
    expect(res.valid).toEqual([
      {
        email: "aarav.reddy@example.com",
        name: "Aarav Reddy",
        rollNo: "24981A0501",
        batch: null,
        dobHash: hashDob("2005-10-13", PEPPER),
      },
      {
        email: "prakash.naidu@example.com",
        name: "Prakash Naidu",
        rollNo: "24981A05YQ",
        batch: null,
        dobHash: MISSING_DOB_HASH,
      },
      {
        email: "raghu.mehta@example.com",
        name: "Raghu Mehta",
        rollNo: "24981A05YR",
        batch: null,
        dobHash: hashDob("2005-05-15", PEPPER),
      },
    ]);
  });

  it("rejects rows missing both DOB and roll number", () => {
    const csv = [
      "email,name,dob,rollNo",
      "a@example.com,Alice,,",
    ].join("\n");

    const res = parseStudentImportCsv(csv, PEPPER);
    expect(res.valid).toEqual([]);
    expect(res.errors).toEqual([{ row: 2, error: "Provide DOB or roll number" }]);
  });

  it("handles 1000+ rows in one CSV", () => {
    const lines = ["roll_number,name,email,dob"];
    for (let i = 1; i <= 1000; i++) {
      lines.push(`24981A${String(i).padStart(4, "0")},Student ${i},s${i}@example.com,13-10-2005`);
    }
    const res = parseStudentImportCsv(lines.join("\n"), PEPPER);
    expect(res.errors).toEqual([]);
    expect(res.valid).toHaveLength(1000);
  });
});
