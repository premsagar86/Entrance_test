import { afterEach, describe, expect, it } from "vitest";
import { envInt, envStr } from "@/lib/env";

const TEST_KEYS = ["__TEST_ENV_INT", "__TEST_ENV_STR"] as const;

afterEach(() => {
  for (const k of TEST_KEYS) delete process.env[k];
});

describe("envInt", () => {
  it("returns fallback when missing, blank, invalid, or below min", () => {
    expect(envInt("__TEST_ENV_INT", 120, 1)).toBe(120);
    process.env.__TEST_ENV_INT = "   ";
    expect(envInt("__TEST_ENV_INT", 120, 1)).toBe(120);
    process.env.__TEST_ENV_INT = "abc";
    expect(envInt("__TEST_ENV_INT", 120, 1)).toBe(120);
    process.env.__TEST_ENV_INT = "0";
    expect(envInt("__TEST_ENV_INT", 120, 1)).toBe(120);
  });

  it("parses and floors valid integers meeting the minimum", () => {
    process.env.__TEST_ENV_INT = " 5000.9 ";
    expect(envInt("__TEST_ENV_INT", 120, 1)).toBe(5000);
  });
});

describe("envStr", () => {
  it("returns trimmed value or fallback when empty", () => {
    expect(envStr("__TEST_ENV_STR", "at_student")).toBe("at_student");
    process.env.__TEST_ENV_STR = "  ";
    expect(envStr("__TEST_ENV_STR", "at_student")).toBe("at_student");
    process.env.__TEST_ENV_STR = " custom_cookie ";
    expect(envStr("__TEST_ENV_STR", "at_student")).toBe("custom_cookie");
  });
});
