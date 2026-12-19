const VIDEO_ID_RE = /^[A-Za-z0-9_-]{11}$/;

const ALLOWED_HOSTS = new Set([
  "youtube.com",
  "www.youtube.com",
  "m.youtube.com",
  "music.youtube.com",
  "youtu.be",
  "www.youtu.be",
  "youtube-nocookie.com",
  "www.youtube-nocookie.com",
]);

/** Extracts an 11-character YouTube video ID from standard watch, share, shorts, live, or embed URLs. */
export function extractYouTubeVideoId(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  const host = url.hostname.toLowerCase();
  if (!ALLOWED_HOSTS.has(host)) return null;

  let candidate = "";
  if (host === "youtu.be" || host === "www.youtu.be") {
    candidate = url.pathname.replace(/^\/+/, "").split("/")[0] ?? "";
  } else if (url.pathname === "/watch" || url.pathname === "/watch/") {
    candidate = url.searchParams.get("v") ?? "";
  } else {
    const m = /^\/(?:embed|shorts|live|v)\/([A-Za-z0-9_-]{11})(?:[/?#]|$)/.exec(url.pathname);
    if (m) candidate = m[1];
  }

  return VIDEO_ID_RE.test(candidate) ? candidate : null;
}

/** Validates and canonicalizes an optional YouTube URL to `https://www.youtube.com/watch?v=<id>`. */
export function parseYouTubeUrl(raw: string | null | undefined): { ok: true; url: string | null } | { ok: false } {
  if (raw === null || raw === undefined) return { ok: true, url: null };
  const trimmed = raw.trim();
  if (!trimmed) return { ok: true, url: null };
  const id = extractYouTubeVideoId(trimmed);
  if (!id) return { ok: false };
  return { ok: true, url: `https://www.youtube.com/watch?v=${id}` };
}

export function getYouTubeEmbedUrl(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const id = extractYouTubeVideoId(raw);
  return id ? `https://www.youtube-nocookie.com/embed/${id}?rel=0` : null;
}
