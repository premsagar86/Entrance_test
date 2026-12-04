import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { Request } from "express";
import { z } from "zod";
import { HttpError, assertSameOrigin } from "../src/lib/auth.js";
import { parseJson } from "../src/lib/http.js";

function mockReq(method: string, headers: Record<string, string>, body?: unknown): Request {
  const lower = Object.fromEntries(Object.entries(headers).map(([k, v]) => [k.toLowerCase(), v]));
  return {
    method,
    body,
    get(name: string) {
      return lower[name.toLowerCase()];
    },
  } as unknown as Request;
}

describe("backend security guards", () => {
  it("allows same-host origin and rejects forged cross-origin requests", () => {
    assert.doesNotThrow(() =>
      assertSameOrigin(
        mockReq("POST", { origin: "https://api.example.edu", host: "api.example.edu", "x-requested-with": "fetch" }),
      ),
    );

    assert.throws(
      () =>
        assertSameOrigin(
          mockReq("POST", { origin: "https://evil.example", host: "api.example.edu", "x-requested-with": "fetch" }),
        ),
      (err: unknown) => err instanceof HttpError && err.status === 403,
    );
  });

  it("allows configured frontend origin when Next.js rewrites proxy /api/*", () => {
    const prev = process.env.ALLOWED_ORIGINS;
    process.env.ALLOWED_ORIGINS = "https://entrance-test-snowy.vercel.app";
    try {
      assert.doesNotThrow(() =>
        assertSameOrigin(
          mockReq("POST", {
            origin: "https://entrance-test-snowy.vercel.app",
            host: "backend.up.railway.app",
            "x-requested-with": "fetch",
          }),
        ),
      );
    } finally {
      if (prev === undefined) delete process.env.ALLOWED_ORIGINS;
      else process.env.ALLOWED_ORIGINS = prev;
    }
  });

  it("enforces body size limit with 413 in parseJson", () => {
    const req = mockReq(
      "POST",
      { origin: "http://localhost:3000", host: "localhost:3000", "x-requested-with": "fetch" },
      Buffer.from(JSON.stringify({ x: "a".repeat(200) })),
    );
    assert.throws(
      () => parseJson(req, z.object({ x: z.string() }), 50),
      (err: unknown) => err instanceof HttpError && err.status === 413,
    );
  });
});
