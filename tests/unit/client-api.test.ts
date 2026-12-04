import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, invalidateApiCache, peekApi } from "@/lib/client-api";

describe("client-api SWR cache & deduplication", () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    invalidateApiCache();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it("deduplicates concurrent GET calls and populates peekApi cache", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ items: [{ id: "t1" }] }), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    );
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const [a, b] = await Promise.all([
      api<{ items: { id: string }[] }>("GET", "/api/admin/tests"),
      api<{ items: { id: string }[] }>("GET", "/api/admin/tests"),
    ]);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(a.ok && b.ok).toBe(true);
    expect(peekApi<{ items: { id: string }[] }>("/api/admin/tests")?.data.items).toEqual([{ id: "t1" }]);
  });

  it("invalidates cached GET entries after a successful mutation", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ items: [{ id: "t1" }] }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ ok: true }), { status: 200 }));
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    await api("GET", "/api/admin/tests");
    expect(peekApi("/api/admin/tests")).not.toBeNull();

    await api("DELETE", "/api/admin/tests/t1");
    expect(peekApi("/api/admin/tests")).toBeNull();
  });

  it("never caches dynamic endpoints like /api/time or /api/health", async () => {
    const fetchMock = vi.fn().mockImplementation(() => Promise.resolve(new Response(JSON.stringify({ serverNow: 123 }), { status: 200 })));
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    await api("GET", "/api/time");
    expect(peekApi("/api/time")).toBeNull();
  });
});
