import { describe, expect, it } from "vitest";
import { hashDob, normalizeDob, parseImportDob, safeEqual, sha256 } from "@/lib/crypto";

describe("crypto helpers", () => {
  it("normalizes valid DOBs and rejects invalid ones", () => {
    expect(normalizeDob("2005-03-09")).toBe("2005-03-09");
    expect(normalizeDob("2005-02-30")).toBeNull();
    expect(normalizeDob("09/03/2005")).toBeNull();
  });
  it("parses CSV import DOBs in YYYY-MM-DD and DD-MM-YYYY formats", () => {
    expect(parseImportDob("2005-10-13")).toBe("2005-10-13");
    expect(parseImportDob("13-10-2005")).toBe("2005-10-13");
    expect(parseImportDob("09/03/2005")).toBe("2005-03-09");
    expect(parseImportDob("2005/03/09")).toBe("2005-03-09");
    expect(parseImportDob("31-02-2005")).toBeNull();
    expect(parseImportDob("")).toBeNull();
  });
  it("hashes DOB deterministically per pepper", () => {
    const p = "x".repeat(32);
    expect(hashDob("2005-03-09", p)).toBe(hashDob("2005-03-09", p));
    expect(hashDob("2005-03-09", p)).not.toBe(hashDob("2005-03-09", "y".repeat(32)));
  });
  it("safeEqual handles differing lengths", () => {
    expect(safeEqual("abc", "abc")).toBe(true);
    expect(safeEqual("abc", "abcd")).toBe(false);
  });
  it("sha256 is stable", () => {
    expect(sha256("a")).toHaveLength(64);
  });
});
