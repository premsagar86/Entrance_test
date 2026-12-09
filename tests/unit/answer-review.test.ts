import { describe, expect, it } from "vitest";
import { countReviewOutcomes, filterReviewItems, formatOptionLabel, getReviewStatus } from "../../src/lib/answer-review";

const SAMPLE = [
  { id: "q1", selectedOption: 2, correctOption: 2, options: ["30", "45", "60 km/h", "90"] },
  { id: "q2", selectedOption: 0, correctOption: 2, options: ["6", "9", "12", "18"] },
  { id: "q3", selectedOption: null, correctOption: 1, options: ["True", "False"] },
];

describe("answer review helpers", () => {
  it("classifies correct, wrong, and skipped answers", () => {
    expect(getReviewStatus(SAMPLE[0])).toBe("correct");
    expect(getReviewStatus(SAMPLE[1])).toBe("wrong");
    expect(getReviewStatus(SAMPLE[2])).toBe("skipped");
  });

  it("formats chosen and correct options", () => {
    expect(formatOptionLabel(SAMPLE[0].options, 2)).toBe("C. 60 km/h");
    expect(formatOptionLabel(SAMPLE[2].options, null)).toBe("None");
    expect(formatOptionLabel(SAMPLE[2].options, 9)).toBe("None");
  });

  it("counts outcomes accurately", () => {
    expect(countReviewOutcomes(SAMPLE)).toEqual({ all: 3, correct: 1, wrong: 1, skipped: 1 });
  });

  it("filters items while preserving original question numbers", () => {
    const wrongOnly = filterReviewItems(SAMPLE, "wrong");
    expect(wrongOnly).toHaveLength(1);
    expect(wrongOnly[0].number).toBe(2);
    expect(wrongOnly[0].item.id).toBe("q2");

    const skippedOnly = filterReviewItems(SAMPLE, "skipped");
    expect(skippedOnly).toHaveLength(1);
    expect(skippedOnly[0].number).toBe(3);

    expect(filterReviewItems(SAMPLE, "all").map((x) => x.number)).toEqual([1, 2, 3]);
  });
});
