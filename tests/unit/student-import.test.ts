import { describe, expect, it } from "vitest";
import { hashDob } from "@/lib/crypto";
import { parseStudentImportCsv } from "@/lib/student-import";

const PEPPER = "p".repeat(32);

describe("student CSV import parser", () => {
  it("parses name, roll_no, dob, and section (plus optional email)", () => {
    const csv = [
      "name,roll_no,dob,section",
      "Aarav Reddy,24981A0501,13-10-2005,CSE-A",
      "Raghu Mehta,24981A05YR,2005-05-15,CSE-B",
    ].join("\n");

    const res = parseStudentImportCsv(csv, PEPPER);
    expect(res.errors).toEqual([]);
    expect(res.valid).toEqual([
      {
        email: null,
        name: "Aarav Reddy",
        rollNo: "24981A0501",
        batch: "CSE-A",
        dobHash: hashDob("2005-10-13", PEPPER),
      },
      {
        email: null,
        name: "Raghu Mehta",
        rollNo: "24981A05YR",
        batch: "CSE-B",
        dobHash: hashDob("2005-05-15", PEPPER),
      },
    ]);
  });

  it("accepts batch alias for section and optional email column", () => {
    const csv = [
      "roll_number,name,dob,batch,email",
      "24981A0502,Diya Nair,2006-01-20,ECE-A,diya@example.com",
    ].join("\n");

    const res = parseStudentImportCsv(csv, PEPPER);
    expect(res.errors).toEqual([]);
    expect(res.valid).toEqual([
      {
        email: "diya@example.com",
        name: "Diya Nair",
        rollNo: "24981A0502",
        batch: "ECE-A",
        dobHash: hashDob("2006-01-20", PEPPER),
      },
    ]);
  });

  it("rejects CSV missing required columns (name, roll no, dob, section)", () => {
    expect(() => parseStudentImportCsv("name,roll_no,dob\nAlice,R1,2006-01-01", PEPPER)).toThrow("Missing column: section");
    expect(() => parseStudentImportCsv("name,dob,section\nAlice,2006-01-01,CSE-A", PEPPER)).toThrow("Missing column: roll no");
  });

  it("rejects rows missing dob, section, or duplicate roll number", () => {
    const csv = [
      "name,roll_no,dob,section",
      "Alice,R1,,CSE-A",
      "Bob,R2,2006-01-01,",
      "Cara,R3,2006-01-01,CSE-A",
      "Cara Dup,r3,2006-01-02,CSE-A",
    ].join("\n");

    const res = parseStudentImportCsv(csv, PEPPER);
    expect(res.valid).toHaveLength(1);
    expect(res.errors).toEqual([
      { row: 2, error: "DOB must be YYYY-MM-DD or DD-MM-YYYY" },
      { row: 3, error: "Invalid name, roll no, section, or email" },
      { row: 5, error: "Duplicate roll no in file" },
    ]);
  });

  it("handles 1000+ rows in one CSV", () => {
    const lines = ["name,roll_no,dob,section"];
    for (let i = 1; i <= 1000; i++) {
      lines.push(`Student ${i},24981A${String(i).padStart(4, "0")},13-10-2005,CSE-A`);
    }
    const res = parseStudentImportCsv(lines.join("\n"), PEPPER);
    expect(res.errors).toEqual([]);
    expect(res.valid).toHaveLength(1000);
  });
});
