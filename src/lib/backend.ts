import { cookies } from "next/headers";
import { normalizeBackendUrl } from "./backend-url.mjs";

export interface ViewerProfile {
  role: "ADMIN" | "SUPER_ADMIN" | "STUDENT";
  name: string;
  email: string | null;
  college?: string;
  inviteCode?: string;
  rollNo?: string | null;
  batch?: string | null;
}

export function getBackendBaseUrl(): string {
  return normalizeBackendUrl(process.env.BACKEND_URL);
}

/** Server-side fetch to the standalone backend, forwarding browser session cookies. */
export async function backendGet<T>(path: string): Promise<{ ok: true; data: T } | { ok: false; status: number }> {
  const cookieHeader = (await cookies()).toString();
  if (!cookieHeader) return { ok: false, status: 401 };
  try {
    const res = await fetch(`${getBackendBaseUrl()}${path}`, {
      method: "GET",
      headers: { cookie: cookieHeader },
      cache: "no-store",
    });
    if (!res.ok) return { ok: false, status: res.status };
    const data = (await res.json()) as T;
    return { ok: true, data };
  } catch {
    return { ok: false, status: 503 };
  }
}

export async function getViewerProfile(role?: "ADMIN" | "STUDENT"): Promise<ViewerProfile | null> {
  const qs = role ? `?role=${role}` : "";
  const res = await backendGet<ViewerProfile>(`/api/auth/me${qs}`);
  return res.ok ? res.data : null;
}
