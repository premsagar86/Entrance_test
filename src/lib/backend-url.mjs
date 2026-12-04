/**
 * Normalizes BACKEND_URL for Next.js rewrites and SSR fetch calls:
 * trims whitespace/quotes, strips trailing slashes, and prepends https:// (or http:// for localhost)
 * when the scheme was omitted in hosting env settings.
 * @param {string | undefined} raw
 * @returns {string}
 */
export function normalizeBackendUrl(raw) {
  let u = (raw ?? "").trim().replace(/^['"]+|['"]+$/g, "").replace(/\/+$/, "");
  if (!u) return "http://127.0.0.1:4000";
  if (!/^https?:\/\//i.test(u)) {
    u = /^(localhost|127\.0\.0\.1)(:|\/|$)/i.test(u) ? `http://${u}` : `https://${u}`;
  }
  return u;
}
