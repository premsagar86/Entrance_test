export type ReviewFilter = "all" | "wrong" | "skipped" | "correct";
export type ReviewStatus = "correct" | "wrong" | "skipped";

export interface ReviewOutcomeLike {
  selectedOption: number | null;
  correctOption: number | null;
}

const LETTERS = "ABCDEF";

/** Classifies a reviewed question as correct, wrong, or skipped. */
export function getReviewStatus(item: ReviewOutcomeLike): ReviewStatus {
  if (item.selectedOption === null) return "skipped";
  return item.correctOption !== null && item.selectedOption === item.correctOption ? "correct" : "wrong";
}

/** Formats an option index like "C. 60 km/h", or "None" when unanswered. */
export function formatOptionLabel(options: string[], index: number | null): string {
  if (index === null || index < 0 || index >= options.length) return "None";
  const letter = LETTERS[index] ?? String(index + 1);
  return `${letter}. ${options[index]}`;
}

/** Counts total, correct, wrong, and skipped questions for filter pills. */
export function countReviewOutcomes<T extends ReviewOutcomeLike>(items: T[]) {
  let correct = 0;
  let wrong = 0;
  let skipped = 0;
  for (const item of items) {
    const status = getReviewStatus(item);
    if (status === "correct") correct++;
    else if (status === "wrong") wrong++;
    else skipped++;
  }
  return { all: items.length, correct, wrong, skipped };
}

/** Filters review items while preserving each item's original 1-based question number. */
export function filterReviewItems<T extends ReviewOutcomeLike>(
  items: T[],
  filter: ReviewFilter,
): { item: T; number: number; status: ReviewStatus }[] {
  const out: { item: T; number: number; status: ReviewStatus }[] = [];
  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    const status = getReviewStatus(item);
    if (filter === "all" || status === filter) {
      out.push({ item, number: i + 1, status });
    }
  }
  return out;
}
