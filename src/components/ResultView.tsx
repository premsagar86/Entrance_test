"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowLeft, BookOpen, CheckCircle2, ChevronDown, Clock, ExternalLink, Eye, MinusCircle, PartyPopper, XCircle } from "lucide-react";
import { motion } from "motion/react";
import { api, errorMessage, peekApi } from "@/lib/client-api";
import { countReviewOutcomes, filterReviewItems, formatOptionLabel, type ReviewFilter } from "@/lib/answer-review";
import { useStudentLiveUpdates } from "@/lib/live-updates";
import { parseYouTubeUrl } from "@/lib/youtube";
import { Badge, Panel, Skeleton, formatDate } from "@/components/admin";
import { CountUp, SPRING_SOFT, SPRING_UI, SpringIn } from "@/components/motion";
import { ErrorText } from "@/components/ui";

interface ReviewItem {
  id: string;
  text: string;
  options: string[];
  correctOption: number | null;
  explanation: string | null;
  marks: number;
  marksEarned?: number;
  selectedOption: number | null;
}
interface Result {
  testTitle: string;
  status: "SUBMITTED" | "EXPIRED";
  submittedAt: string | null;
  violationCount?: number;
  terminationReason?: string | null;
  released: boolean;
  showAnswers?: boolean;
  explanationUrl?: string | null;
  negativeMarking?: number;
  score?: number;
  totalMarks?: number;
  percentage?: number;
  correct?: number;
  wrong?: number;
  unanswered?: number;
  review?: ReviewItem[];
}

const LETTERS = "ABCDEF";

export function ResultView({ attemptId }: { attemptId: string }) {
  const [data, setData] = useState<Result | null>(() => peekApi<Result>(`/api/student/attempts/${attemptId}/result`)?.data ?? null);
  const [error, setError] = useState("");
  const [drawn, setDrawn] = useState(false);
  const [filter, setFilter] = useState<ReviewFilter>("all");
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [expandAll, setExpandAll] = useState(false);
  const reviewRef = useRef<HTMLDivElement>(null);
  const hashHandled = useRef(false);

  const refresh = useCallback(() => {
    api<Result>("GET", `/api/student/attempts/${attemptId}/result`).then((res) => {
      if (!res.ok) return setError(res.status === 404 ? "We could not find this result." : res.status === 409 ? "This test is still in progress." : errorMessage(res));
      setError("");
      setData(res.data);
    });
  }, [attemptId]);

  useEffect(() => {
    let active = true;
    api<Result>("GET", `/api/student/attempts/${attemptId}/result`).then((res) => {
      if (!active) return;
      if (!res.ok) return setError(res.status === 404 ? "We could not find this result." : res.status === 409 ? "This test is still in progress." : errorMessage(res));
      setError("");
      setData(res.data);
    });
    return () => {
      active = false;
    };
  }, [attemptId]);

  useStudentLiveUpdates(["results", "tests"], refresh);

  // Draw the ring on the next frame so the stroke animates from empty.
  useEffect(() => {
    if (!data) return;
    const id = requestAnimationFrame(() => setDrawn(true));
    return () => cancelAnimationFrame(id);
  }, [data]);

  const openPaperExplanation = useCallback(() => {
    if (data?.review) {
      setFilter("all");
      setExpandAll(true);
      setExpanded({});
    }
    requestAnimationFrame(() => {
      reviewRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  }, [data?.review]);

  useEffect(() => {
    if (!data?.released || hashHandled.current) return;
    if (typeof window !== "undefined" && window.location.hash === "#paper-explanation") {
      hashHandled.current = true;
      const id = requestAnimationFrame(() => openPaperExplanation());
      return () => cancelAnimationFrame(id);
    }
  }, [data?.released, openPaperExplanation]);

  const back = (
    <Link href="/results" className="group inline-flex items-center gap-1.5 text-sm font-medium text-slate-500 transition hover:text-brand-600">
      <ArrowLeft className="h-4 w-4 transition-transform group-hover:-translate-x-0.5" /> Back to my results
    </Link>
  );

  if (error) {
    return (
      <div className="space-y-3">
        <ErrorText message={error} />
        {back}
      </div>
    );
  }
  if (!data) {
    return (
      <div className="space-y-5">
        <Skeleton className="h-8 w-56" />
        <Panel>
          <div className="flex items-center gap-8">
            <Skeleton className="h-36 w-36 rounded-full" />
            <div className="space-y-3">
              <Skeleton className="h-4 w-24" />
              <Skeleton className="h-10 w-40" />
            </div>
          </div>
        </Panel>
      </div>
    );
  }

  if (!data.released) {
    return (
      <div className="space-y-4">
        {back}
        <Panel className="border-amber-200 bg-gradient-to-r from-amber-50/70 to-white">
          <div className="flex items-start gap-4">
            <span className="lp-float flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-amber-100 text-amber-600">
              <Clock className="h-6 w-6" />
            </span>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-lg font-semibold text-slate-900">{data.testTitle}</h1>
                {data.terminationReason === "MAX_TAB_VIOLATIONS" && <Badge tone="red">Auto-submitted after tab-switch limit</Badge>}
                {data.terminationReason === "TEST_STOPPED" && <Badge tone="amber">Stopped by administrator</Badge>}
              </div>
              <p className="mt-1 text-sm text-slate-600">Your test was submitted on {formatDate(data.submittedAt)}. Your result has not been released yet. Please check back later.</p>
            </div>
          </div>
        </Panel>
      </div>
    );
  }

  const pct = data.percentage ?? 0;
  const tone = pct >= 60 ? "green" : pct >= 40 ? "amber" : "red";
  const ring = tone === "green" ? "stroke-emerald-500" : tone === "amber" ? "stroke-amber-500" : "stroke-red-500";
  const great = pct >= 70;
  const parsedYoutube = parseYouTubeUrl(data.explanationUrl);
  const youtubeUrl = parsedYoutube.ok ? parsedYoutube.url : null;
  const hasExplanationContent = Boolean(youtubeUrl) || Boolean(data.review);

  return (
    <div className="space-y-6">
      {back}
      <Panel className={great ? "overflow-hidden border-emerald-200" : ""}>
        {great && <div className="pointer-events-none absolute -right-16 -top-16 h-56 w-56 rounded-full bg-emerald-300/20 blur-3xl" />}
        <div className="relative flex flex-wrap items-center justify-between gap-2">
          <h1 className="text-xl font-bold tracking-tight text-slate-900">{data.testTitle}</h1>
          <div className="flex flex-wrap items-center gap-2">
            {data.terminationReason === "MAX_TAB_VIOLATIONS" && <Badge tone="red">Auto-submitted after tab-switch limit</Badge>}
            {data.terminationReason === "TEST_STOPPED" && <Badge tone="amber">Stopped by administrator</Badge>}
            {data.status === "EXPIRED" && <Badge tone="amber">Auto-submitted when time ran out</Badge>}
          </div>
        </div>
        <div className="relative mt-6 flex flex-wrap items-center gap-6 lg:gap-8">
          <div role="img" aria-label={`${pct}%`} className="relative h-36 w-36">
            <svg viewBox="0 0 36 36" className="h-36 w-36 -rotate-90">
              <circle cx="18" cy="18" r="15.9" fill="none" strokeWidth="3" className="stroke-slate-100" />
              <circle
                cx="18"
                cy="18"
                r="15.9"
                fill="none"
                strokeWidth="3"
                strokeLinecap="round"
                strokeDasharray={`${drawn ? Math.min(100, pct) : 0} 100`}
                className={`${ring} transition-[stroke-dasharray] duration-[1400ms] ease-out motion-reduce:transition-none`}
                style={{ filter: great ? "drop-shadow(0 0 3px rgb(16 185 129 / 0.6))" : undefined }}
              />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center">
              <span className="font-mono text-3xl font-bold text-slate-900">
                <CountUp value={pct} suffix="%" duration={1300} />
              </span>
            </div>
          </div>
          <div>
            <p className="label-mono text-slate-500">Your score</p>
            <p className="mt-1 font-mono text-5xl font-bold tracking-tight text-slate-900">
              <CountUp value={data.score ?? 0} />
              <span className="text-2xl text-slate-400"> / {data.totalMarks}</span>
            </p>
            {great && (
              <motion.p initial={{ opacity: 0, scale: 0.85 }} animate={{ opacity: 1, scale: 1 }} transition={SPRING_UI} className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-sm font-medium text-emerald-700 ring-1 ring-emerald-200">
                <PartyPopper className="h-4 w-4" /> Great work!
              </motion.p>
            )}
          </div>
          <dl className="grid grid-cols-3 gap-2 text-center text-sm sm:gap-3">
            <Stat i={0} icon={<CheckCircle2 className="h-5 w-5 text-emerald-500" />} label="Correct" value={data.correct ?? 0} tone="bg-emerald-50" />
            <Stat i={1} icon={<XCircle className="h-5 w-5 text-red-500" />} label="Wrong" value={data.wrong ?? 0} tone="bg-red-50" />
            <Stat i={2} icon={<MinusCircle className="h-5 w-5 text-slate-400" />} label="Skipped" value={data.unanswered ?? 0} tone="bg-slate-50" />
          </dl>
          {youtubeUrl ? (
            <a
              href={youtubeUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-10 shrink-0 items-center gap-2 rounded-xl border border-brand-200 bg-brand-50 px-4 text-sm font-semibold text-brand-700 transition hover:bg-brand-100"
            >
              <BookOpen className="h-4 w-4" /> Paper explanation <ExternalLink className="h-3.5 w-3.5" />
            </a>
          ) : (
            <button
              type="button"
              onClick={openPaperExplanation}
              className={`inline-flex h-10 shrink-0 items-center gap-2 rounded-xl border px-4 text-sm font-semibold transition ${
                hasExplanationContent
                  ? "border-brand-200 bg-brand-50 text-brand-700 hover:bg-brand-100"
                  : "border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100"
              }`}
            >
              <BookOpen className="h-4 w-4" /> Paper explanation
            </button>
          )}
        </div>
      </Panel>

      <div ref={reviewRef} id="paper-explanation" className="scroll-mt-6 space-y-6">
        {data.review ? (
          (() => {
            const counts = countReviewOutcomes(data.review);
            const visibleItems = filterReviewItems(data.review, filter);
            const filterTabs: { key: ReviewFilter; label: string; count: number; tone: string }[] = [
              { key: "all", label: "All", count: counts.all, tone: "bg-slate-900 text-white" },
              { key: "wrong", label: "Wrong", count: counts.wrong, tone: "bg-red-600 text-white" },
              { key: "skipped", label: "Skipped", count: counts.skipped, tone: "bg-slate-600 text-white" },
              { key: "correct", label: "Correct", count: counts.correct, tone: "bg-emerald-600 text-white" },
            ];
            return (
              <Panel
                index={2}
                title="Answer & mistake review"
                description="Compare what you picked with the correct answer and explanation for every question."
              >
                <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Filter answers by result">
                    {filterTabs.map((t) => {
                      const active = filter === t.key;
                      return (
                        <button
                          key={t.key}
                          type="button"
                          role="tab"
                          aria-selected={active}
                          onClick={() => setFilter(t.key)}
                          className={`rounded-full px-3 py-1.5 text-xs font-semibold transition ${
                            active ? t.tone : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                          }`}
                        >
                          {t.label} ({t.count})
                        </button>
                      );
                    })}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const next = !expandAll;
                      setExpandAll(next);
                      setExpanded({});
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 transition hover:bg-slate-50"
                  >
                    <Eye className="h-3.5 w-3.5" />
                    {expandAll ? "Compact view" : "Show all options"}
                  </button>
                </div>

                {visibleItems.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-slate-200 px-4 py-8 text-center text-sm text-slate-500">
                    {filter === "wrong"
                      ? "No wrong answers in this test."
                      : filter === "skipped"
                        ? "No skipped questions in this test."
                        : "No questions match this filter."}
                  </p>
                ) : (
                  <ol className="space-y-3">
                    {visibleItems.map(({ item: q, number, status }, i) => {
                      const isOpen = expanded[q.id] ?? expandAll;
                      const chosenLabel = formatOptionLabel(q.options, q.selectedOption);
                      const correctLabel = q.correctOption !== null ? formatOptionLabel(q.options, q.correctOption) : null;
                      const cardTone =
                        status === "skipped"
                          ? "border-slate-200 bg-white"
                          : status === "correct"
                            ? "border-emerald-200 bg-emerald-50/40"
                            : "border-red-200 bg-red-50/40";
                      return (
                        <motion.li
                          key={q.id}
                          initial={{ opacity: 0, y: 10 }}
                          animate={{ opacity: 1, y: 0 }}
                          transition={{ ...SPRING_SOFT, delay: Math.min(i, 10) * 0.02 }}
                          className={`rounded-xl border p-3.5 sm:p-4 ${cardTone}`}
                        >
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <p className="min-w-0 flex-1 basis-52 whitespace-pre-wrap break-words text-sm font-medium text-slate-900">
                              <span className="mr-1.5 font-mono font-semibold text-slate-500">Q{number}</span>
                              {q.text}
                            </p>
                            <div className="flex shrink-0 items-center gap-1.5">
                              {typeof q.marksEarned === "number" && (
                                <span
                                  className={`font-mono text-xs font-semibold ${
                                    q.marksEarned > 0
                                      ? "text-emerald-700"
                                      : q.marksEarned < 0
                                        ? "text-red-700"
                                        : "text-slate-400"
                                  }`}
                                >
                                  {q.marksEarned > 0 ? `+${q.marksEarned}` : q.marksEarned}
                                </span>
                              )}
                              {status === "skipped" ? (
                                <Badge>Skipped</Badge>
                              ) : status === "correct" ? (
                                <Badge tone="green">Correct</Badge>
                              ) : (
                                <Badge tone="red">Wrong</Badge>
                              )}
                            </div>
                          </div>

                          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
                            <p className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 break-words [&>span]:min-w-0">
                              <span>
                                Chosen:{" "}
                                <strong className={status === "wrong" ? "text-red-700" : status === "correct" ? "text-emerald-800" : "text-slate-700"}>
                                  {chosenLabel}
                                </strong>
                              </span>
                              {status !== "correct" && correctLabel && (
                                <>
                                  <span className="text-slate-300">·</span>
                                  <span>
                                    Correct: <strong className="text-emerald-700">{correctLabel}</strong>
                                  </span>
                                </>
                              )}
                            </p>
                            <button
                              type="button"
                              onClick={() => setExpanded((prev) => ({ ...prev, [q.id]: !isOpen }))}
                              className="inline-flex items-center gap-1 font-medium text-slate-500 hover:text-brand-600"
                            >
                              {isOpen ? "Hide options" : "All options"}
                              <ChevronDown className={`h-3.5 w-3.5 transition-transform ${isOpen ? "rotate-180" : ""}`} />
                            </button>
                          </div>

                          {isOpen && (
                            <ul className="mt-3 space-y-1.5 text-sm">
                              {q.options.map((o, j) => {
                                const isCorrect = q.correctOption === j;
                                const isPicked = q.selectedOption === j;
                                return (
                                  <li
                                    key={j}
                                    className={`flex items-center gap-2 rounded-lg px-3 py-1.5 ${
                                      isCorrect
                                        ? "bg-emerald-100/70 text-emerald-900 ring-1 ring-emerald-200"
                                        : isPicked
                                          ? "bg-red-100/70 text-red-900 ring-1 ring-red-200"
                                          : "bg-white/80"
                                    }`}
                                  >
                                    <span className="font-semibold">{LETTERS[j] ?? j + 1}.</span>
                                    <span>{o}</span>
                                    <span className="ml-auto flex shrink-0 items-center gap-1 text-xs font-medium">
                                      {isCorrect ? (
                                        <>
                                          <CheckCircle2 className="h-3.5 w-3.5" /> Correct answer
                                        </>
                                      ) : isPicked ? (
                                        <>
                                          <XCircle className="h-3.5 w-3.5" /> Your answer
                                        </>
                                      ) : (
                                        ""
                                      )}
                                    </span>
                                  </li>
                                );
                              })}
                            </ul>
                          )}

                          {q.explanation && (
                            <p className="mt-3 rounded-lg bg-white/85 px-3 py-2 text-xs text-slate-600 sm:text-sm">
                              <span className="font-semibold text-slate-700">Explanation:</span> {q.explanation}
                            </p>
                          )}
                        </motion.li>
                      );
                    })}
                  </ol>
                )}
              </Panel>
            );
          })()
        ) : !youtubeUrl ? (
          <Panel index={1} className="border-slate-200 bg-slate-50/60">
            <p className="text-sm text-slate-600">
              No paper explanation video or answer review has been added for this test yet. Once your administrator adds a video link or enables answer review, it will appear here.
            </p>
          </Panel>
        ) : null}
      </div>
    </div>
  );
}

function Stat({ icon, label, value, tone, i }: { icon: React.ReactNode; label: string; value: number; tone: string; i: number }) {
  return (
    <SpringIn delay={(i + 2) * 0.04} className={`rounded-xl px-2 py-2.5 sm:px-4 sm:py-3 ${tone}`}>
      <div className="flex justify-center">{icon}</div>
      <dd className="mt-1 font-mono text-xl font-bold text-slate-900">
        <CountUp value={value} />
      </dd>
      <dt className="text-xs text-slate-500">{label}</dt>
    </SpringIn>
  );
}
