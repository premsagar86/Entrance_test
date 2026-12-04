import { afterEach, describe, expect, it, vi } from "vitest";
import { backendGet, getBackendBaseUrl, getViewerProfile } from "@/lib/backend";

const mockCookies = vi.hoisted(() => ({ value: "" }));

vi.mock("next/headers", () => ({
  cookies: async () => ({ toString: () => mockCookies.value }),
}));

describe("frontend-backend separation boundary", () => {
  const prevUrl = process.env.BACKEND_URL;
  const origFetch = globalThis.fetch;

  afterEach(() => {
    if (prevUrl === undefined) delete process.env.BACKEND_URL;
    else process.env.BACKEND_URL = prevUrl;
    globalThis.fetch = origFetch;
    mockCookies.value = "";
  });

  it("normalizes BACKEND_URL with missing schemes, quotes, and defaults cleanly", () => {
    delete process.env.BACKEND_URL;
    expect(getBackendBaseUrl()).toBe("http://127.0.0.1:4000");

    process.env.BACKEND_URL = "https://api.example.edu///";
    expect(getBackendBaseUrl()).toBe("https://api.example.edu");

    process.env.BACKEND_URL = '"api.example.edu/"';
    expect(getBackendBaseUrl()).toBe("https://api.example.edu");

    process.env.BACKEND_URL = "localhost:4000/";
    expect(getBackendBaseUrl()).toBe("http://localhost:4000");
  });

  it("skips backend call when browser has no cookies and returns 401", async () => {
    const spy = vi.fn();
    globalThis.fetch = spy as typeof fetch;
    mockCookies.value = "";
    const res = await backendGet("/api/auth/me");
    expect(res).toEqual({ ok: false, status: 401 });
    expect(spy).not.toHaveBeenCalled();
  });

  it("forwards cookies to backend API with no-store caching", async () => {
    process.env.BACKEND_URL = "http://127.0.0.1:4000";
    mockCookies.value = "at_student=tok123";
    const spy = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ role: "STUDENT", name: "Asha", email: "a@x.edu" }), { status: 200 }),
    );
    globalThis.fetch = spy as typeof fetch;

    const profile = await getViewerProfile("STUDENT");
    expect(profile).toEqual({ role: "STUDENT", name: "Asha", email: "a@x.edu" });
    expect(spy).toHaveBeenCalledWith("http://127.0.0.1:4000/api/auth/me?role=STUDENT", {
      method: "GET",
      headers: { cookie: "at_student=tok123" },
      cache: "no-store",
    });
  });
});
