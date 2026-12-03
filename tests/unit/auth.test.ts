import { describe, expect, it, vi } from "vitest";
import { HttpError, assertSameOrigin, handleError } from "@/lib/auth";

function makeReq(method: string, headers: Record<string, string> = {}) {
  return new Request("http://localhost:3000/api/test", { method, headers });
}

describe("assertSameOrigin", () => {
  it("allows safe methods without origin headers", () => {
    expect(() => assertSameOrigin(makeReq("GET"))).not.toThrow();
    expect(() => assertSameOrigin(makeReq("HEAD"))).not.toThrow();
  });

  it("allows matching origin, host, and fetch header on POST", () => {
    expect(() =>
      assertSameOrigin(makeReq("POST", { origin: "https://exam.example.edu", host: "exam.example.edu", "x-requested-with": "fetch" })),
    ).not.toThrow();
  });

  it("rejects missing, mismatched, or malformed origins with 403", () => {
    const cases: Record<string, string>[] = [
      { host: "exam.example.edu", "x-requested-with": "fetch" },
      { origin: "https://evil.example", host: "exam.example.edu", "x-requested-with": "fetch" },
      { origin: "not-a-valid-url", host: "exam.example.edu", "x-requested-with": "fetch" },
      { origin: "https://exam.example.edu", host: "exam.example.edu" },
    ];
    for (const headers of cases) {
      expect(() => assertSameOrigin(makeReq("POST", headers))).toThrowError(HttpError);
      try {
        assertSameOrigin(makeReq("POST", headers));
      } catch (e) {
        expect((e as HttpError).status).toBe(403);
      }
    }
  });
});

describe("handleError", () => {
  it("hides internal error messages and stack details from responses", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const res = handleError(new Error("postgresql://secret-connection-string failed"));
    spy.mockRestore();
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: "Internal error" });
  });
});
