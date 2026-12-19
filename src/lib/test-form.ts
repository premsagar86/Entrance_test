import { parseYouTubeUrl } from "./youtube";

export interface TestSettingsValues {
  title: string;
  durationMin: string;
  negativeMarking: string;
  startAt: string;
  endAt: string;
  holdResults: boolean;
  showAnswers: boolean;
  explanationUrl?: string;
  tabSwitchGuard: boolean;
  status?: "DRAFT" | "PUBLISHED" | "CLOSED";
}

export const DURATION_PRESETS = [15, 30, 45, 60, 90, 120] as const;
export const NEGATIVE_PRESETS = [
  { label: "None (0)", value: "0" },
  { label: "-0.25", value: "0.25" },
  { label: "-0.33", value: "0.33" },
  { label: "-0.5", value: "0.5" },
  { label: "-1", value: "1" },
] as const;

/** Validates shared test creation and settings fields. */
export function validateTestSettings(
  v: Pick<TestSettingsValues, "title" | "durationMin" | "negativeMarking" | "startAt" | "endAt" | "explanationUrl">,
): Record<string, string> {
  const errors: Record<string, string> = {};
  const dur = Number(v.durationMin);
  const neg = Number(v.negativeMarking);
  if (!v.title.trim()) errors.title = "Title is required.";
  if (!Number.isInteger(dur) || dur < 1 || dur > 600) errors.durationMin = "Enter whole minutes between 1 and 600.";
  if (!Number.isFinite(neg) || neg < 0 || neg > 1) errors.negativeMarking = "Enter a fraction between 0 and 1.";
  if (v.startAt && v.endAt && new Date(v.endAt) <= new Date(v.startAt)) errors.endAt = "End must be after the start.";
  if (v.explanationUrl && !parseYouTubeUrl(v.explanationUrl).ok) {
    errors.explanationUrl = "Enter a valid YouTube video URL (e.g. https://www.youtube.com/watch?v=...).";
  }
  return errors;
}

/** Computes readiness checks for publishing a test immediately. */
export function getPublishReadiness(opts: {
  questionCount: number;
  missingKeyCount: number;
  assignedCount: number;
  willAutoAssign?: boolean;
}) {
  const questionsReady = opts.questionCount > 0 && opts.missingKeyCount === 0;
  const audienceReady = opts.assignedCount > 0 || Boolean(opts.willAutoAssign);
  return {
    questionsReady,
    audienceReady,
    canPublish: questionsReady,
  };
}
