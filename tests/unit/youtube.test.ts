import { describe, expect, it } from "vitest";
import { extractYouTubeVideoId, getYouTubeEmbedUrl, parseYouTubeUrl } from "@/lib/youtube";
import { validateTestSettings } from "@/lib/test-form";

describe("YouTube explanation URL helpers", () => {
  it("normalizes watch, share, shorts, and live links and produces safe nocookie embeds", () => {
    const id = "dQw4w9WgXcQ";
    expect(extractYouTubeVideoId(`https://youtu.be/${id}?si=abc`)).toBe(id);
    expect(parseYouTubeUrl(`https://www.youtube.com/watch?v=${id}&t=10`)).toEqual({
      ok: true,
      url: `https://www.youtube.com/watch?v=${id}`,
    });
    expect(getYouTubeEmbedUrl(`https://youtube.com/shorts/${id}`)).toBe(
      `https://www.youtube-nocookie.com/embed/${id}?rel=0`,
    );
  });

  it("validates explanationUrl inside validateTestSettings", () => {
    expect(
      validateTestSettings({
        title: "Mock Test",
        durationMin: "60",
        negativeMarking: "0",
        startAt: "",
        endAt: "",
        explanationUrl: "https://evil.example/watch?v=dQw4w9WgXcQ",
      }).explanationUrl,
    ).toBeTruthy();

    expect(
      validateTestSettings({
        title: "Mock Test",
        durationMin: "60",
        negativeMarking: "0",
        startAt: "",
        endAt: "",
        explanationUrl: "https://youtu.be/dQw4w9WgXcQ",
      }),
    ).toEqual({});
  });
});
