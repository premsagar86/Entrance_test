"use client";

import { Fragment, useCallback, useEffect, useMemo, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { ArrowUpDown, BarChart3, ChevronRight, Download, Eye, EyeOff, ExternalLink, Medal, PlayCircle, RefreshCw, RotateCcw, Search, Send, Trash2, Trophy } from "lucide-react";
import { motion } from "motion/react";
import { api, errorMessage, peekApi, prefetchApi } from "@/lib/client-api";
import { notifyLiveUpdate } from "@/lib/live-updates";
import { TEST_RESULT_BANDS, matchesPerformanceBand, type PerformanceBand } from "@/lib/performance-bands";
import { parseYouTubeUrl } from "@/lib/youtube";
import { Avatar, Badge, Button, Empty, LinkButton, PageHeader, Panel, Select, Skeleton, SkeletonCards, SkeletonRows, Spinner, formatDate } from "@/components/admin";
import { CountUp, Expand, SPRING_SOFT, SpringIn } from "@/components/motion";
import { StopTestControl } from "@/components/StopTestControl";
import { usePendingActions, useToast } from "@/components/Toast";
import { ErrorText, Segmented } from "@/components/ui";

interface Row {
  rank: number;
  attemptId: string;
  name: string;
  email: string | null;
  rollNo: string | null;
  batch: string | null;
  score: number;
  totalMarks: number;
  percentage: number;
  correct: number;
  wrong: number;
  skipped: number;
  status: "SUBMITTED" | "EXPIRED";
  submittedAt: string | null;
  timeTakenSec: number | null;
  violationCount?: number;
  terminationReason?: string | null;
}
interface Person {
  studentId: string;
  name: string;
  email: string | null;
  rollNo: string | null;
  batch: string | null;
  attemptId?: string;
}
interface Data {
  test: { id: string; title: string; status: string; totalMarks: number; questionCount: number; holdResults: boolean; showAnswers: boolean; explanationUrl?: string | null; resultsReleasedAt: string | null };
  rows: Row[];
  notStarted: Person[];
  inProgress: Person[];
  stats: { attempts: number; average: number; median: number; highest: number; lowest: number; passRate: number; passPercent: number } | null;
  distribution: number[];
  questionStats: { order: number; text: string; correctPct: number; wrongPct: number; skippedPct: number }[];
}
interface Detail {
  status: string;
  startedAt: string;
  submittedAt: string | null;
  violationCount?: number;
  terminationReason?: string | null;
  questions: { id: string; text: string; options: string[]; correctOption: number | null; selectedOption: number | null; order: number }[];
}

type Tab = "results" | "notStarted" | "inProgress";
type SortKey = "rank" | "name" | "score" | "time";

const LETTERS = "ABCDEF";
const mins = (s: number | null) => (s === null ? "-" : s < 60 ? `${s}s` : `${Math.floor(s / 60)}m ${s % 60}s`);

export default function ResultsPage() {
  const { id } = useParams<{ id: string }>();
  const [data, setData] = useState<Data | null>(() => peekApi<Data>(`/api/admin/tests/${id}/results`)?.data ?? null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(() => !peekApi<Data>(`/api/admin/tests/${id}/results`));
  const [refreshing, setRefreshing] = useState(false);
  const [tab, setTab] = useState<Tab>("results");
  const [q, setQ] = useState("");
  const [batch, setBatch] = useState("");
  const [band, setBand] = useState<PerformanceBand>("all");
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: "rank", dir: 1 });
  const [open, setOpen] = useState<string | null>(null);
  const [releasing, setReleasing] = useState(false);
  const [includeAnswers, setIncludeAnswers] = useState(true);
  const [togglingAnswers, setTogglingAnswers] = useState(false);
  const [videoDraft, setVideoDraft] = useState<string | null>(null);
  const [savingVideo, setSavingVideo] = useState(false);
  const [videoError, setVideoError] = useState("");
  const toast = useToast();
  const pending = usePendingActions();

  const applyResults = useCallback((res: Awaited<ReturnType<typeof api<Data>>>) => {
    setLoading(false);
    setRefreshing(false);
    if (!res.ok) return setError(res.status === 404 ? "This test no longer exists." : errorMessage(res));
    setError("");
    setData(res.data);
  }, []);
  const load = useCallback(
    async (manual = false) => {
      if (manual) setRefreshing(true);
      applyResults(await api<Data>("GET", `/api/admin/tests/${id}/results`));
    },
    [id, applyResults],
  );
  useEffect(() => {
    let active = true;
    api<Data>("GET", `/api/admin/tests/${id}/results`).then((res) => {
      if (active) applyResults(res);
    });
    return () => {
      active = false;
    };
  }, [id, applyResults]);

  const batches = useMemo(() => Array.from(new Set([...(data?.rows ?? []), ...(data?.notStarted ?? [])].map((r) => r.batch).filter(Boolean) as string[])).sort(), [data]);

  const matches = useCallback(
    (p: { name: string; email: string | null; rollNo: string | null; batch: string | null }) => {
      const t = q.trim().toLowerCase();
      return (!batch || p.batch === batch) && (!t || p.name.toLowerCase().includes(t) || (p.email ?? "").toLowerCase().includes(t) || (p.rollNo ?? "").toLowerCase().includes(t));
    },
    [q, batch],
  );

  const preBandRows = useMemo(
    () => (data?.rows ?? []).filter((r) => !pending.has(`attempt:${r.attemptId}`) && matches(r)),
    [data, matches, pending],
  );

  const bandCounts = useMemo(() => {
    return {
      all: preBandRows.length,
      lt40: preBandRows.filter((r) => matchesPerformanceBand(r.percentage, "lt40")).length,
      "40to75": preBandRows.filter((r) => matchesPerformanceBand(r.percentage, "40to75")).length,
      gt75: preBandRows.filter((r) => matchesPerformanceBand(r.percentage, "gt75")).length,
      "100": preBandRows.filter((r) => matchesPerformanceBand(r.percentage, "100")).length,
    } as Record<PerformanceBand, number>;
  }, [preBandRows]);

  const rows = useMemo(() => {
    const list = preBandRows.filter((r) => matchesPerformanceBand(r.percentage, band));
    const v = (r: Row) => (sort.key === "rank" ? r.rank : sort.key === "name" ? r.name.toLowerCase() : sort.key === "score" ? r.score : r.timeTakenSec ?? Infinity);
    return list.sort((a, b) => (v(a) < v(b) ? -1 : v(a) > v(b) ? 1 : 0) * sort.dir);
  }, [preBandRows, band, sort]);

  const scheduleAttemptReset = useCallback(
    (attemptId: string, studentName?: string) => {
      if (open === attemptId) setOpen(null);
      toast.undo({
        text: studentName ? `Reset attempt for ${studentName}.` : "Attempt reset. The student can start again.",
        pendingKey: `attempt:${attemptId}`,
        onUndo: () => {},
        onCommit: async () => {
          const res = await api("POST", `/api/admin/attempts/${attemptId}/reset`);
          if (!res.ok) return { ok: false, error: errorMessage(res) };
          load();
        },
        beacon: { url: `/api/admin/attempts/${attemptId}/reset`, method: "POST" },
      });
    },
    [open, toast, load],
  );

  function toggleSort(key: SortKey) {
    setSort((s) => (s.key === key ? { key, dir: (s.dir * -1) as 1 | -1 } : { key, dir: key === "score" ? -1 : 1 }));
  }

  async function release() {
    setReleasing(true);
    const res = await api("POST", `/api/admin/tests/${id}/release`, { showAnswers: includeAnswers });
    setReleasing(false);
    if (res.ok) {
      notifyLiveUpdate("results", id);
      notifyLiveUpdate("tests", id);
      toast(
        includeAnswers
          ? "Results released. Students can now see their scores and mistakes."
          : "Results released. Students can now see their scores.",
      );
      load();
    } else {
      toast(errorMessage(res), "error");
    }
  }

  async function toggleStudentAnswers() {
    if (!data) return;
    const next = !data.test.showAnswers;
    setTogglingAnswers(true);
    const res = await api("PATCH", `/api/admin/tests/${id}`, { showAnswers: next });
    setTogglingAnswers(false);
    if (res.ok) {
      notifyLiveUpdate("results", id);
      toast(next ? "Answer & mistake review is now visible to students." : "Answer review hidden from students (scores still visible).");
      load();
    } else {
      toast(errorMessage(res), "error");
    }
  }

  async function saveVideoLink(nextUrlRaw: string) {
    if (!data) return;
    const parsed = parseYouTubeUrl(nextUrlRaw);
    if (!parsed.ok) {
      setVideoError("Enter a valid YouTube video URL (e.g. https://www.youtube.com/watch?v=...).");
      return;
    }
    setVideoError("");
    setSavingVideo(true);
    const res = await api("PATCH", `/api/admin/tests/${id}`, { explanationUrl: parsed.url });
    setSavingVideo(false);
    if (res.ok) {
      setVideoDraft(null);
      notifyLiveUpdate("results", id);
      notifyLiveUpdate("tests", id);
      toast(parsed.url ? "Paper explanation YouTube link saved for this test." : "Paper explanation YouTube link removed.");
      load();
    } else {
      toast(errorMessage(res), "error");
    }
  }

  if (loading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-9 w-72" />
        <SkeletonCards count={4} />
        <Panel>
          <SkeletonRows rows={5} />
        </Panel>
      </div>
    );
  }
  if (!data) return <div className="space-y-3"><ErrorText message={error || "Not found."} /><Link href="/admin/tests" className="text-sm text-brand-600 hover:underline">Back to tests</Link></div>;

  const { test, stats } = data;
  const heldBack = test.holdResults && !test.resultsReleasedAt;
  const maxBucket = Math.max(1, ...data.distribution);

  return (
    <>
      <PageHeader
        back={{ href: `/admin/tests/${test.id}`, label: "Back to test" }}
        icon={BarChart3}
        title={`Results: ${test.title}`}
        subtitle={`${test.questionCount} questions, ${test.totalMarks} marks`}
        action={
          <>
            <Button onClick={() => load(true)} busy={refreshing}>
              <RefreshCw className="h-4 w-4" /> Refresh
            </Button>
            <LinkButton href={`/api/admin/tests/${test.id}/export`}>
              <Download className="h-4 w-4" /> Export CSV
            </LinkButton>
          </>
        }
      />

      {heldBack ? (
        <Panel className="mb-6 border-amber-300 bg-gradient-to-r from-amber-50/70 to-white">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <p className="font-semibold text-slate-900">Results are on hold</p>
                {test.status === "CLOSED" && <Badge tone="red">Test stopped</Badge>}
              </div>
              <p className="text-sm text-slate-500">Students see &quot;result pending&quot; until you release them.</p>
              <label className="flex cursor-pointer items-center gap-2 pt-1 text-sm text-slate-700">
                <input
                  type="checkbox"
                  checked={includeAnswers}
                  onChange={(e) => setIncludeAnswers(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-brand-600 focus:ring-brand-500"
                />
                <span>Also show right/wrong answers &amp; mistakes to students</span>
              </label>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              {test.status === "PUBLISHED" && (
                <StopTestControl testId={id} testTitle={test.title} inProgressCount={data.inProgress.length} onStopped={load} />
              )}
              <Button variant="primary" busy={releasing} onClick={release}><Send className="h-4 w-4" /> Release results</Button>
            </div>
          </div>
        </Panel>
      ) : (
        <Panel className="mb-6 border-slate-200 bg-slate-50/60">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5 text-sm">
              {test.status === "CLOSED" && <Badge tone="red">Test stopped</Badge>}
              <Badge tone={test.showAnswers ? "green" : "gray"}>
                {test.showAnswers ? "Answer review visible to students" : "Scores only (answers hidden)"}
              </Badge>
              <span className="text-slate-500">
                {test.showAnswers
                  ? "Students can see what they picked, what was wrong, and the correct answer."
                  : "Students can see their score, but not question-by-question answers."}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {test.status === "PUBLISHED" && (
                <StopTestControl small testId={id} testTitle={test.title} inProgressCount={data.inProgress.length} onStopped={load} />
              )}
              <Button small busy={togglingAnswers} onClick={toggleStudentAnswers}>
                {test.showAnswers ? <><EyeOff className="h-3.5 w-3.5" /> Hide answer review</> : <><Eye className="h-3.5 w-3.5" /> Show answers &amp; mistakes</>}
              </Button>
            </div>
          </div>
        </Panel>
      )}
      <Panel className="mb-6 border-slate-200 bg-white">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void saveVideoLink(videoDraft ?? test.explanationUrl ?? "");
          }}
          className="flex flex-col gap-3 lg:flex-row lg:items-end"
          noValidate
        >
          <div className="min-w-0 flex-1">
            <label htmlFor="explanation-youtube-url" className="flex items-center gap-2 text-sm font-semibold text-slate-900">
              <PlayCircle className="h-4 w-4 text-brand-600" /> Paper explanation YouTube link
            </label>
            <p className="mt-0.5 text-xs text-slate-500">
              Attach or update the YouTube explanation video for <strong>{test.title}</strong>. Only students taking this test can open this link after results are visible.
            </p>
            <input
              id="explanation-youtube-url"
              type="url"
              value={videoDraft ?? test.explanationUrl ?? ""}
              onChange={(e) => {
                setVideoDraft(e.target.value);
                if (videoError) setVideoError("");
              }}
              placeholder="https://www.youtube.com/watch?v=..."
              maxLength={500}
              className="input-base mt-2 h-10 w-full"
            />
            {videoError && <p className="mt-1 text-xs font-medium text-red-600">{videoError}</p>}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {test.explanationUrl && (
              <a
                href={test.explanationUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-100"
              >
                <ExternalLink className="h-3.5 w-3.5" /> Open video
              </a>
            )}
            {test.explanationUrl && (
              <Button small type="button" variant="ghost" disabled={savingVideo} onClick={() => void saveVideoLink("")} className="text-red-600 hover:bg-red-50 hover:text-red-700">
                <Trash2 className="h-3.5 w-3.5" /> Remove
              </Button>
            )}
            <Button type="submit" variant="primary" busy={savingVideo}>
              Save link
            </Button>
          </div>
        </form>
      </Panel>
      <ErrorText message={error} />

      {!stats ? (
        <Empty title="No submissions yet" text={`${data.inProgress.length} in progress, ${data.notStarted.length} not started.`} />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            <Stat i={0} label="Submitted" value={stats.attempts} />
            <Stat i={1} label="Average" value={stats.average} sub={`of ${test.totalMarks}`} />
            <Stat i={2} label="Median" value={stats.median} />
            <Stat i={3} label="Highest / lowest" text={`${stats.highest} / ${stats.lowest}`} />
            <Stat i={4} label={`Pass rate (≥${stats.passPercent}%)`} value={stats.passRate} suffix="%" />
          </div>

          <div className="mt-6 grid gap-6 xl:grid-cols-2">
            <Panel index={2} title="Score distribution" description="Number of students by percentage band. Click a bar to filter results.">
              <div role="img" aria-label={`Score distribution: ${data.distribution.join(", ")} students per 10 percent band`} className="flex h-40 items-end gap-1.5">
                {data.distribution.map((n, i) => {
                  const targetBand: PerformanceBand = i < 4 ? "lt40" : i <= 7 ? "40to75" : "gt75";
                  return (
                    <button
                      key={i}
                      type="button"
                      onClick={() => {
                        setTab("results");
                        setBand((prev) => (prev === targetBand ? "all" : targetBand));
                      }}
                      className="flex h-full flex-1 flex-col items-center justify-end gap-1 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-400"
                    >
                      <span className="text-xs text-slate-500">{n || ""}</span>
                      <motion.div
                        initial={{ scaleY: 0 }}
                        animate={{ scaleY: 1 }}
                        transition={{ ...SPRING_SOFT, delay: i * 0.03 }}
                        className="w-full origin-bottom rounded-t bg-gradient-to-t from-brand-600 to-amber-400 transition-[filter] hover:brightness-110"
                        title={`${n} student${n === 1 ? "" : "s"} (${i * 10}–${i * 10 + 10}%)`}
                        style={{ height: `${(n / maxBucket) * 100}%`, minHeight: n ? 4 : 0 }}
                      />
                      <span className="text-[10px] text-slate-400">{i * 10}</span>
                    </button>
                  );
                })}
              </div>
              <p className="mt-1 text-center text-xs text-slate-400">Percentage (band start)</p>
            </Panel>

            <Panel index={3} title="Question accuracy" description="Hardest questions first. Green = correct, red = wrong, grey = skipped.">
              <ul className="max-h-64 space-y-3 overflow-y-auto pr-1">
                {[...data.questionStats].sort((a, b) => a.correctPct - b.correctPct).map((s, qi) => (
                  <li key={s.order}>
                    <div className="flex items-start justify-between gap-2 text-sm">
                      <span className="line-clamp-1"><span className="font-semibold text-slate-500">Q{s.order}</span> {s.text}</span>
                      <span className="shrink-0 font-medium">{s.correctPct}%</span>
                    </div>
                    <div className="mt-1 flex h-2 overflow-hidden rounded-full bg-slate-100" role="img" aria-label={`${s.correctPct}% correct, ${s.wrongPct}% wrong, ${s.skippedPct}% skipped`}>
                      <motion.div initial={{ scaleX: 0 }} animate={{ scaleX: 1 }} transition={{ ...SPRING_SOFT, delay: qi * 0.03 }} className="origin-left bg-emerald-500" style={{ width: `${s.correctPct}%` }} />
                      <motion.div initial={{ scaleX: 0 }} animate={{ scaleX: 1 }} transition={{ ...SPRING_SOFT, delay: qi * 0.03 }} className="origin-left bg-red-500" style={{ width: `${s.wrongPct}%` }} />
                      <motion.div initial={{ scaleX: 0 }} animate={{ scaleX: 1 }} transition={{ ...SPRING_SOFT, delay: qi * 0.03 }} className="origin-left bg-slate-300" style={{ width: `${s.skippedPct}%` }} />
                    </div>
                  </li>
                ))}
              </ul>
            </Panel>
          </div>
        </>
      )}

      <Panel index={4} className="mt-6">
        <div className="mb-4 flex flex-wrap items-center gap-3">
          <div className="w-full md:w-auto md:min-w-[26rem]">
            <Segmented value={tab} onChange={setTab} options={[{ value: "results", label: `Results (${data.rows.length})` }, { value: "notStarted", label: `Not attempted (${data.notStarted.length})` }, { value: "inProgress", label: `In progress (${data.inProgress.length})` }]} />
          </div>
          <div className="relative w-full sm:ml-auto sm:w-64">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input className="input-base h-10 pl-9" placeholder="Search name, email, roll no" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search" />
          </div>
          {batches.length > 0 && (
            <Select className="w-full sm:w-auto" value={batch} onChange={(e) => setBatch(e.target.value)} aria-label="Filter by batch">
              <option value="">All batches</option>
              {batches.map((b) => <option key={b} value={b}>{b}</option>)}
            </Select>
          )}
        </div>

        {tab === "results" && (
          <div className="mb-4 flex flex-wrap gap-1.5" role="tablist" aria-label="Filter results by score band">
            {TEST_RESULT_BANDS.map((b) => {
              const active = band === b.key;
              return (
                <button
                  key={b.key}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  title={b.description}
                  onClick={() => setBand(b.key)}
                  className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition ${
                    active ? "bg-slate-900 text-white" : "bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50"
                  }`}
                >
                  {b.label}
                  <span className={`rounded-full px-1.5 font-mono text-[11px] ${active ? "bg-white/20 text-white" : "bg-slate-100 text-slate-500"}`}>
                    {bandCounts[b.key] ?? 0}
                  </span>
                </button>
              );
            })}
          </div>
        )}

        {tab === "results" && (
          rows.length === 0 ? <Empty title={data.rows.length ? "No students match your filters" : "No submissions yet"} /> : (
            <>
              <div className="space-y-3 md:hidden">
                {rows.map((r) => {
                  const isOpen = open === r.attemptId;
                  return (
                    <div key={r.attemptId} className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm">
                      <button
                        type="button"
                        onClick={() => setOpen(isOpen ? null : r.attemptId)}
                        className="flex w-full items-start gap-3 text-left"
                      >
                        <RankBadge rank={r.rank} />
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <p className="truncate font-medium text-slate-900">{r.name}</p>
                            <Badge tone={r.percentage >= 60 ? "green" : r.percentage >= 40 ? "amber" : "red"}>{r.percentage}%</Badge>
                          </div>
                          <p className="truncate text-xs text-slate-500">{[r.rollNo, r.email].filter(Boolean).join(" · ")}</p>
                          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600">
                            <span className="font-mono font-semibold text-slate-900">{r.score} / {r.totalMarks}</span>
                            <span className="font-mono">C/W/S: {r.correct}/{r.wrong}/{r.skipped}</span>
                            <span>{mins(r.timeTakenSec)}</span>
                            {r.batch && <Badge tone="blue">{r.batch}</Badge>}
                            {r.terminationReason === "MAX_TAB_VIOLATIONS" ? (
                              <Badge tone="red">Tab limit ({r.violationCount ?? 4})</Badge>
                            ) : (r.violationCount ?? 0) > 0 ? (
                              <Badge tone="amber">{r.violationCount} warnings</Badge>
                            ) : null}
                          </div>
                        </div>
                        <ChevronRight className={`mt-1 h-4 w-4 shrink-0 text-slate-400 transition-transform duration-200 ${isOpen ? "rotate-90 text-brand-600" : ""}`} />
                      </button>
                      <Expand open={isOpen}>
                        {isOpen && (
                          <div className="mt-3 border-t border-slate-100 pt-3">
                            <AttemptDetail attemptId={r.attemptId} onReset={() => scheduleAttemptReset(r.attemptId, r.name)} />
                          </div>
                        )}
                      </Expand>
                    </div>
                  );
                })}
              </div>

              <div className="hidden overflow-x-auto md:block">
                <table className="tbl min-w-[760px]">
                <thead>
                  <tr>
                    <Th onClick={() => toggleSort("rank")}>Rank</Th>
                    <Th onClick={() => toggleSort("name")}>Student</Th>
                    <th>Batch</th>
                    <Th onClick={() => toggleSort("score")}>Score</Th>
                    <th>C / W / S</th>
                    <Th onClick={() => toggleSort("time")}>Time</Th>
                    <th>Submitted</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <Fragment key={r.attemptId}>
                      <tr
                        onClick={() => setOpen(open === r.attemptId ? null : r.attemptId)}
                        onMouseEnter={() => prefetchApi(`/api/admin/attempts/${r.attemptId}`)}
                        className="cursor-pointer"
                      >
                        <td><RankBadge rank={r.rank} /></td>
                        <td>
                          <div className="flex items-center gap-3">
                            <Avatar name={r.name} size={32} />
                            <div className="min-w-0">
                              <div className="truncate font-medium text-slate-900">{r.name}</div>
                              <div className="truncate text-xs text-slate-500">{[r.rollNo, r.email].filter(Boolean).join(" · ")}</div>
                            </div>
                          </div>
                        </td>
                        <td>{r.batch ? <Badge tone="blue">{r.batch}</Badge> : "-"}</td>
                        <td>
                          <div className="flex items-center gap-3">
                            <span className="font-mono"><span className="font-semibold text-slate-900">{r.score}</span><span className="text-slate-400"> / {r.totalMarks}</span></span>
                            <Badge tone={r.percentage >= 60 ? "green" : r.percentage >= 40 ? "amber" : "red"}>{r.percentage}%</Badge>
                          </div>
                        </td>
                        <td className="font-mono text-xs text-slate-600">{r.correct} / {r.wrong} / {r.skipped}</td>
                        <td>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span>{mins(r.timeTakenSec)}</span>
                            {r.status === "EXPIRED" && <Badge tone="amber">auto</Badge>}
                            {r.terminationReason === "TEST_STOPPED" && <Badge tone="amber">stopped</Badge>}
                            {r.terminationReason === "MAX_TAB_VIOLATIONS" ? (
                              <Badge tone="red">tab limit ({r.violationCount ?? 4})</Badge>
                            ) : (r.violationCount ?? 0) > 0 ? (
                              <Badge tone="amber">{r.violationCount} warn</Badge>
                            ) : null}
                          </div>
                        </td>
                        <td className="text-slate-500">{formatDate(r.submittedAt)}</td>
                        <td className="text-slate-400"><ChevronRight className={`h-4 w-4 transition-transform duration-300 ${open === r.attemptId ? "rotate-90 text-brand-600" : ""}`} /></td>
                      </tr>
                      {open === r.attemptId && (
                        <tr>
                          <td colSpan={8} className="!bg-slate-50/80 !p-4">
                            <Expand open>
                              <AttemptDetail attemptId={r.attemptId} onReset={() => scheduleAttemptReset(r.attemptId, r.name)} />
                            </Expand>
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  ))}
                </tbody>
                </table>
              </div>
            </>
          )
        )}

        {tab !== "results" && (
          <PeopleList
            people={(tab === "notStarted" ? data.notStarted : data.inProgress.filter((p) => !p.attemptId || !pending.has(`attempt:${p.attemptId}`))).filter(matches)}
            inProgress={tab === "inProgress"}
            onReset={(attemptId, name) => scheduleAttemptReset(attemptId, name)}
          />
        )}
      </Panel>
    </>
  );
}

function Th({ children, onClick }: { children: React.ReactNode; onClick: () => void }) {
  return (
    <th>
      <button onClick={onClick} className="inline-flex items-center gap-1 uppercase tracking-wide transition hover:text-brand-600">
        {children}
        <ArrowUpDown className="h-3 w-3" />
      </button>
    </th>
  );
}

function RankBadge({ rank }: { rank: number }) {
  if (rank > 3) return <span className="flex h-8 w-8 items-center justify-center font-mono text-sm font-semibold text-slate-500">{rank}</span>;
  const tone = ["from-amber-400 to-yellow-300 text-amber-950", "from-slate-300 to-slate-200 text-slate-700", "from-orange-400 to-amber-300 text-orange-950"][rank - 1];
  return (
    <span className={`flex h-8 w-8 items-center justify-center rounded-full bg-gradient-to-br shadow-sm ${tone}`} title={`Rank ${rank}`}>
      {rank === 1 ? <Trophy className="h-4 w-4" /> : <Medal className="h-4 w-4" />}
    </span>
  );
}

function Stat({ label, value, text, sub, suffix, i = 0 }: { label: string; value?: number; text?: string; sub?: string; suffix?: string; i?: number }) {
  return (
    <SpringIn delay={i * 0.04} className="card-hover rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
      <p className="label-mono text-slate-500">{label}</p>
      <p className="mt-2 font-mono text-2xl font-bold tracking-tight text-slate-900">
        {value !== undefined ? <CountUp value={value} suffix={suffix} /> : text}
        {sub && <span className="ml-1 font-sans text-sm font-normal text-slate-400">{sub}</span>}
      </p>
    </SpringIn>
  );
}

function PeopleList({ people, inProgress, onReset }: { people: Person[]; inProgress: boolean; onReset: (attemptId: string, name: string) => void }) {
  if (people.length === 0) return <Empty title={inProgress ? "Nobody is taking this test right now" : "Everyone assigned has attempted this test"} />;
  return (
    <ul className="divide-y divide-slate-100 text-sm">
      {people.map((p) => (
        <li key={p.studentId} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
          <div className="flex min-w-0 flex-1 items-center gap-3">
            <Avatar name={p.name} size={32} />
            <div className="min-w-0">
              <p className="truncate font-medium">{p.name}</p>
              <p className="truncate text-xs text-slate-500">{[p.rollNo, p.email].filter(Boolean).join(" · ")}</p>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {p.batch && <Badge tone="blue">{p.batch}</Badge>}
            {inProgress && p.attemptId && (
              <Button small variant="ghost" onClick={() => onReset(p.attemptId!, p.name)} className="text-red-600 hover:bg-red-50 hover:text-red-700">
                <RotateCcw className="h-3.5 w-3.5" /> Reset
              </Button>
            )}
          </div>
        </li>
      ))}
    </ul>
  );
}

function AttemptDetail({ attemptId, onReset }: { attemptId: string; onReset: () => void }) {
  const [d, setD] = useState<Detail | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    api<Detail>("GET", `/api/admin/attempts/${attemptId}`).then((res) => (res.ok ? setD(res.data) : setError(errorMessage(res))));
  }, [attemptId]);

  if (error) return <ErrorText message={error} />;
  if (!d) return <Spinner label="Loading answers..." />;
  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-sm text-slate-500">Started {formatDate(d.startedAt)}{d.submittedAt ? `, submitted ${formatDate(d.submittedAt)}` : ""}</p>
          {d.terminationReason === "MAX_TAB_VIOLATIONS" ? (
            <Badge tone="red">Auto-submitted after tab limit ({d.violationCount ?? 4} violations)</Badge>
          ) : d.terminationReason === "TEST_STOPPED" ? (
            <Badge tone="amber">Stopped by admin</Badge>
          ) : (d.violationCount ?? 0) > 0 ? (
            <Badge tone="amber">{d.violationCount} tab-switch warnings</Badge>
          ) : null}
        </div>
        <Button small variant="ghost" onClick={onReset} className="text-red-600 hover:bg-red-50 hover:text-red-700">
          <RotateCcw className="h-3.5 w-3.5" /> Reset so they can retake
        </Button>
      </div>
      <ol className="space-y-2">
        {d.questions.map((q, i) => {
          const ok = q.selectedOption !== null && q.selectedOption === q.correctOption;
          return (
            <li key={q.id} className={`rounded-lg border p-3 text-sm ${q.selectedOption === null ? "border-slate-200 bg-white" : ok ? "border-emerald-200 bg-emerald-50/40" : "border-red-200 bg-red-50/40"}`}>
              <div className="flex items-start justify-between gap-2">
                <p><span className="font-semibold text-slate-500">Q{i + 1}</span> {q.text}</p>
                {q.selectedOption === null ? <Badge>Skipped</Badge> : ok ? <Badge tone="green">Correct</Badge> : <Badge tone="red">Wrong</Badge>}
              </div>
              <p className="mt-1.5 text-xs text-slate-500">
                Chosen: <strong>{q.selectedOption === null ? "none" : `${LETTERS[q.selectedOption]}. ${q.options[q.selectedOption]}`}</strong>
                {!ok && q.correctOption !== null && <> · Correct: <strong>{LETTERS[q.correctOption]}. {q.options[q.correctOption]}</strong></>}
              </p>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
