import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { extractYouTubeVideoId, getYouTubeEmbedUrl, parseYouTubeUrl } from "../src/lib/youtube.js";

describe("YouTube explanation URL helpers", () => {
  it("normalizes watch, short, live, and embed YouTube URLs to canonical watch and nocookie embed URLs", () => {
    const id = "dQw4w9WgXcQ";
    for (const url of [
      `https://www.youtube.com/watch?v=${id}`,
      `https://youtu.be/${id}?t=42`,
      `https://youtube.com/shorts/${id}`,
      `https://www.youtube.com/live/${id}?feature=share`,
      `https://www.youtube-nocookie.com/embed/${id}`,
    ]) {
      assert.equal(extractYouTubeVideoId(url), id);
      assert.deepEqual(parseYouTubeUrl(url), { ok: true, url: `https://www.youtube.com/watch?v=${id}` });
      assert.equal(getYouTubeEmbedUrl(url), `https://www.youtube-nocookie.com/embed/${id}?rel=0`);
    }
  });

  it("allows clearing with null or blank strings", () => {
    assert.deepEqual(parseYouTubeUrl(null), { ok: true, url: null });
    assert.deepEqual(parseYouTubeUrl(undefined), { ok: true, url: null });
    assert.deepEqual(parseYouTubeUrl("   "), { ok: true, url: null });
  });

  it("rejects non-YouTube hosts, javascript schemes, and malformed IDs", () => {
    for (const bad of [
      "javascript:alert(1)",
      "https://evil.com/watch?v=dQw4w9WgXcQ",
      "https://youtube.com/watch?v=short",
      "ftp://youtube.com/watch?v=dQw4w9WgXcQ",
      "not a url",
    ]) {
      assert.deepEqual(parseYouTubeUrl(bad), { ok: false });
      assert.equal(getYouTubeEmbedUrl(bad), null);
    }
  });
});
