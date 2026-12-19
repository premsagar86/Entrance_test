"use client";

import { CalendarClock, Clock, ShieldCheck, Sliders } from "lucide-react";
import { DURATION_PRESETS, NEGATIVE_PRESETS, type TestSettingsValues } from "@/lib/test-form";
import { FieldError, Select, Toggle } from "@/components/admin";
import { Field } from "@/components/ui";

/** Shared responsive settings grid used in both test creation and the publish workspace. */
export function TestSettingsFields({
  values,
  onChange,
  errors,
  showStatus = false,
}: {
  values: TestSettingsValues;
  onChange: (next: TestSettingsValues) => void;
  errors: Record<string, string>;
  showStatus?: boolean;
}) {
  const set = <K extends keyof TestSettingsValues>(key: K, val: TestSettingsValues[K]) => onChange({ ...values, [key]: val });

  return (
    <div className="space-y-5">
      {/* Basics & timing */}
      <div className="rounded-xl border border-slate-200/80 bg-slate-50/40 p-4 sm:p-5">
        <div className="mb-4 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-500">
          <Clock className="h-3.5 w-3.5 text-brand-600" /> Title, duration &amp; status
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <Field label="Test title" placeholder="e.g. Aptitude Assessment - Batch A" value={values.title} onChange={(e) => set("title", e.target.value)} maxLength={200} />
            <FieldError message={errors.title} />
          </div>

          <div>
            <Field label="Duration (minutes)" type="number" min={1} max={600} value={values.durationMin} onChange={(e) => set("durationMin", e.target.value)} />
            <div className="mt-2 flex flex-wrap gap-1.5">
              {DURATION_PRESETS.map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => set("durationMin", String(m))}
                  className={`rounded-md px-2 py-0.5 font-mono text-xs font-medium transition ${
                    values.durationMin === String(m)
                      ? "bg-brand-600 text-white"
                      : "bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-brand-50 hover:text-brand-700"
                  }`}
                >
                  {m}m
                </button>
              ))}
            </div>
            <FieldError message={errors.durationMin} />
          </div>

          {showStatus ? (
            <div>
              <Select label="Test status" value={values.status ?? "DRAFT"} onChange={(e) => set("status", e.target.value as TestSettingsValues["status"])}>
                <option value="DRAFT">Draft (hidden from students)</option>
                <option value="PUBLISHED">Published (live / scheduled)</option>
                <option value="CLOSED">Closed (stopped)</option>
              </Select>
              <p className="mt-1.5 text-xs text-slate-500">Only published tests are visible to assigned students.</p>
            </div>
          ) : (
            <div />
          )}
        </div>
      </div>

      {/* Schedule & scoring */}
      <div className="rounded-xl border border-slate-200/80 bg-slate-50/40 p-4 sm:p-5">
        <div className="mb-4 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-500">
          <CalendarClock className="h-3.5 w-3.5 text-brand-600" /> Schedule &amp; negative marking
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <Field label="Opens at (optional)" type="datetime-local" value={values.startAt} onChange={(e) => set("startAt", e.target.value)} hint="Leave blank to open immediately when published." />
          </div>
          <div>
            <Field label="Closes at (optional)" type="datetime-local" value={values.endAt} onChange={(e) => set("endAt", e.target.value)} hint="Active timers auto-submit at closing time." />
            <FieldError message={errors.endAt} />
          </div>
          <div className="sm:col-span-2">
            <Field label="Negative marking per wrong answer (0 to 1)" type="number" step="0.05" min={0} max={1} value={values.negativeMarking} onChange={(e) => set("negativeMarking", e.target.value)} />
            <div className="mt-2 flex flex-wrap gap-1.5">
              {NEGATIVE_PRESETS.map((p) => (
                <button
                  key={p.value}
                  type="button"
                  onClick={() => set("negativeMarking", p.value)}
                  className={`rounded-md px-2.5 py-0.5 font-mono text-xs font-medium transition ${
                    values.negativeMarking === p.value
                      ? "bg-brand-600 text-white"
                      : "bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-brand-50 hover:text-brand-700"
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>
            <FieldError message={errors.negativeMarking} />
          </div>
        </div>
      </div>

      {/* Security & result rules */}
      <div className="rounded-xl border border-slate-200/80 bg-slate-50/40 p-4 sm:p-5">
        <div className="mb-4 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-500">
          <ShieldCheck className="h-3.5 w-3.5 text-brand-600" /> Security &amp; result visibility
        </div>
        <div className="grid gap-3">
          <div className="rounded-xl border border-slate-200 bg-white p-3.5 sm:p-4">
            <Toggle
              label="Tab-switch & fullscreen guard"
              description="When on, requires single-tab + desktop fullscreen and auto-submits after 3 warnings. Turn off to allow taking the test freely."
              checked={values.tabSwitchGuard}
              onChange={(v) => set("tabSwitchGuard", v)}
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="rounded-xl border border-slate-200 bg-white p-3.5 sm:p-4">
              <Toggle
                label="Show right/wrong answers & mistakes"
                description="Students see their picked answers, mistakes, and correct answers once results are visible."
                checked={values.showAnswers}
                onChange={(v) => set("showAnswers", v)}
              />
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-3.5 sm:p-4">
              <Toggle
                label="Hold results until I release them"
                description="Off means students see results immediately after submit."
                checked={values.holdResults}
                onChange={(v) => set("holdResults", v)}
              />
            </div>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-3.5 sm:p-4">
            <Field
              label="Paper explanation YouTube link (optional)"
              type="url"
              placeholder="https://www.youtube.com/watch?v=..."
              value={values.explanationUrl ?? ""}
              onChange={(e) => set("explanationUrl", e.target.value)}
              maxLength={500}
              hint="Shown to students under Paper explanation after this test's results are visible."
            />
            <FieldError message={errors.explanationUrl} />
          </div>
        </div>
      </div>
    </div>
  );
}

/** Displays a crisp icon label for sections without duplicating spacing. */
export function SectionEyebrow({ label }: { label: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 font-mono text-[11px] font-semibold uppercase tracking-wider text-slate-500">
      <Sliders className="h-3 w-3 text-brand-600" /> {label}
    </span>
  );
}
