import { notifyLiveUpdate } from "@/lib/live-channel";

export interface ApiResult<T = unknown> {
  ok: boolean;
  status: number;
  data: T & { error?: string };
}

const NETWORK_ERROR = { error: "Network error. Check your connection." };
const CACHE_TTL_MS = 60_000;
const MAX_CACHE_ENTRIES = 80;

interface CacheEntry {
  at: number;
  result: ApiResult<unknown>;
}

const cache = new Map<string, CacheEntry>();
const inflight = new Map<string, Promise<ApiResult<unknown>>>();

function isCacheableGet(url: string): boolean {
  return (
    url.startsWith("/api/") &&
    !url.startsWith("/api/auth/") &&
    !url.startsWith("/api/health") &&
    !url.startsWith("/api/time")
  );
}

function setCached(url: string, result: ApiResult<unknown>) {
  if (!result.ok || !isCacheableGet(url)) return;
  if (cache.size >= MAX_CACHE_ENTRIES) {
    const oldest = cache.keys().next().value;
    if (oldest) cache.delete(oldest);
  }
  cache.delete(url);
  cache.set(url, { at: Date.now(), result });
}

/** Clears cached GET entries matching a prefix (or all entries on logout/login). */
export function invalidateApiCache(prefix?: string) {
  if (!prefix) {
    cache.clear();
    return;
  }
  for (const key of cache.keys()) {
    if (key.startsWith(prefix)) cache.delete(key);
  }
}

/** Synchronously reads a fresh-enough cached GET response so pages paint immediately without skeleton flash. */
export function peekApi<T = unknown>(url: string, maxAgeMs = CACHE_TTL_MS): ApiResult<T> | null {
  const entry = cache.get(url);
  if (!entry) return null;
  if (Date.now() - entry.at > maxAgeMs) return null;
  return entry.result as ApiResult<T>;
}

async function send<T>(url: string, init: RequestInit): Promise<ApiResult<T>> {
  try {
    const res = await fetch(url, {
      ...init,
      headers: { "x-requested-with": "fetch", ...(init.headers as Record<string, string> | undefined) },
    });
    const data = (await res.json().catch(() => ({}))) as T & { error?: string };
    return { ok: res.ok, status: res.status, data };
  } catch {
    return { ok: false, status: 0, data: NETWORK_ERROR as T & { error?: string } };
  }
}

function invalidateAfterMutation(url: string) {
  if (url.startsWith("/api/auth/")) {
    invalidateApiCache();
    return;
  }
  if (url.startsWith("/api/admin/questions") || url.startsWith("/api/admin/tests")) {
    invalidateApiCache("/api/admin/tests");
    invalidateApiCache("/api/admin/documents");
    notifyLiveUpdate("tests");
    notifyLiveUpdate("results");
    return;
  }
  if (url.startsWith("/api/admin/students")) {
    invalidateApiCache("/api/admin/students");
    invalidateApiCache("/api/admin/batches");
    notifyLiveUpdate("profile");
    return;
  }
  if (url.startsWith("/api/admin/documents")) {
    invalidateApiCache("/api/admin/documents");
    invalidateApiCache("/api/admin/tests");
    return;
  }
  if (url.startsWith("/api/admin/attempts")) {
    invalidateApiCache("/api/admin/tests");
    invalidateApiCache("/api/admin/attempts");
    notifyLiveUpdate("tests");
    notifyLiveUpdate("results");
    return;
  }
  if (url.startsWith("/api/student/")) {
    invalidateApiCache("/api/student/");
  }
}

/** JSON request carrying the custom header the server requires for CSRF defence, with GET deduplication & SWR cache. */
export function api<T = unknown>(
  method: "GET" | "POST" | "PATCH" | "DELETE" | "PUT",
  url: string,
  body?: unknown,
  opts?: { keepalive?: boolean },
): Promise<ApiResult<T>> {
  if (method === "GET" && body === undefined && isCacheableGet(url)) {
    const active = inflight.get(url);
    if (active) return active as Promise<ApiResult<T>>;
    const p = send<T>(url, { method: "GET", keepalive: opts?.keepalive }).then((res) => {
      inflight.delete(url);
      setCached(url, res);
      return res;
    });
    inflight.set(url, p);
    return p;
  }

  return send<T>(url, {
    keepalive: opts?.keepalive,
    method,
    headers: body === undefined ? {} : { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  }).then((res) => {
    if (res.ok) invalidateAfterMutation(url);
    return res;
  });
}

/** Warms the in-memory GET cache on link hover/focus without throwing or duplicating in-flight calls. */
export function prefetchApi(url: string) {
  if (typeof window === "undefined" || !isCacheableGet(url)) return;
  if (peekApi(url, 15_000)) return;
  void api("GET", url);
}

export const postJson = <T = unknown>(url: string, body: unknown) => api<T>("POST", url, body);

export function uploadFile<T = unknown>(url: string, file: File) {
  const form = new FormData();
  form.append("file", file);
  return send<T>(url, { method: "POST", body: form }).then((res) => {
    if (res.ok) invalidateAfterMutation(url);
    return res;
  });
}

export function postText<T = unknown>(url: string, text: string) {
  return send<T>(url, { method: "POST", headers: { "content-type": "text/csv" }, body: text }).then((res) => {
    if (res.ok) invalidateAfterMutation(url);
    return res;
  });
}

/** Friendly message for a failed result. */
export function errorMessage(res: ApiResult, fallback = "Something went wrong."): string {
  if (res.status === 0) return "Network error. Check your connection.";
  if (res.status === 401) return "Your session expired. Please sign in again.";
  if (res.status === 429) return "Too many requests. Please wait a moment.";
  if (res.status >= 500) return "Server error. Please try again.";
  return res.data.error ?? fallback;
}
