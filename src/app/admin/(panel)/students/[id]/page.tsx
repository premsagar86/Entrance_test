"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import {
  AlertTriangle,
  Award,
  BarChart3,
  BookOpen,
  CheckCircle2,
  Clock,
  RotateCcw,
  Search,
  Send,
  ShieldAlert,
  Trash2,
} from "lucide-react";
import { api, errorMessage, peekApi } from "@/lib/client-api";
import { formatYearLabel } from "@/lib/academic-years";
import { PERFORMANCE_BANDS, bandBadgeTone, bandBarClass, matchesPerformanceBand, type PerformanceBand } from "@/lib/performance-bands";
import { Avatar, Badge, Button, Empty, LinkButton, PageHeader, Panel, Skeleton, SkeletonRows, formatDate } from "@/components/admin";
import { AssignTestModal } from "@/components/AssignTestModal";
import { CountUp, SpringIn } from "@/components/motion";
import { useToast } from "@/components/Toast";
import { ErrorText } from "@/components/ui";

interface StudentDetailResponse {
  student: {
    id: string;
    name: string;
    email: string | null;
    rollNo: string | null;
    year: number | null;
    batch: string | null;
    hasDob: boolean;
    hasPassword: boolean;
    createdAt: string;
  };
  stats: {
    assignedCount: number;
    completedCount: number;
    inProgressCount: number;
    notAttemptedCount: number;
    avgPct: number | null;
    bestPct: number | null;
    perfectCount: number;
  };
  tests: {
    testId: string;
    title: string;
    testStatus: "DRAFT" | "PUBLISHED" | "CLOSED";
    durationMin: number;
    questionCount: number;
    totalMarks: number;
    attemptId: string | null;
    attemptStatus: "IN_PROGRESS" | "SUBMITTED" | "EXPIRED" | "NOT_ATTEMPTED";
    score: number | null;
    percentage: number | null;
    timeTakenSec: number | null;
    startedAt: string | null;
    submittedAt: string | null;
    violationCount: number;
    terminationReason: string | null;
  }[];
}

const fmtDuration = (sec: number | null) =>
  sec === null ? "-" : sec < 60 ? `${sec}s` : `${Math.floor(sec / 60)}m ${sec % 60}s`;

function attemptLabel(t: StudentDetailResponse["tests"][number]): { text: string; tone: "green" | "amber" | "red" | "blue" | "gray" } {
  if (t.attemptStatus === "NOT_ATTEMPTED") return { text: "Not attempted", tone: "gray" };
  if (t.attemptStatus === "IN_PROGRESS") return { text: "In progress", tone: "amber" };
  if (t.terminationReason === "MAX_TAB_VIOLATIONS") return { text: "Tab limit", tone: "red" };
  if (t.terminationReason === "TEST_STOPPED") return { text: "Stopped by admin", tone: "red" };
  if (t.attemptStatus === "EXPIRED" || t.terminationReason === "EXPIRED") return { text: "Timed out", tone: "amber" };
  return { text: "Submitted", tone: "green" };
}

export default function StudentDetailPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const toast = useToast();

  const cached = peekApi<StudentDetailResponse>(`/api/admin/students/${id}/performance`);
  const [data, setData] = useState<StudentDetailResponse | null>(() => cached?.data ?? null);
  const [loading, setLoading] = useState(() => !cached);
  const [error, setError] = useState("");
  const [q, setQ] = useState("");
  const [band, setBand] = useState<PerformanceBand>("all");
  const [assignOpen, setAssignOpen] = useState(false);

  const load = useCallback(async () => {
    const res = await api<StudentDetailResponse>("GET", `/api/admin/students/${id}/performance`);
    setLoading(false);
    if (!res.ok) {
      setError(res.status === 404 ? "Student not found." : errorMessage(res));
      return;
    }
    setError("");
    setData(res.data);
  }, [id]);

  useEffect(() => {
    let active = true;
    api<StudentDetailResponse>("GET", `/api/admin/students/${id}/performance`).then((res) => {
      if (!active) return;
      setLoading(false);
      if (!res.ok) {
        setError(res.status === 404 ? "Student not found." : errorMessage(res));
        return;
      }
      setError("");
      setData(res.data);
    });
    return () => {
      active = false;
    };
  }, [id]);

  const filteredTests = useMemo(() => {
    if (!data) return [];
    const needle = q.trim().toLowerCase();
    return data.tests.filter(
      (t) =>
        (!needle || t.title.toLowerCase().includes(needle)) &&
        matchesPerformanceBand(t.percentage, band),
    );
  }, [data, q, band]);

  const bandCounts = useMemo(() => {
    const list = data?.tests ?? [];
    return {
      all: list.length,
      lt40: list.filter((t) => matchesPerformanceBand(t.percentage, "lt40")).length,
      "40to75": list.filter((t) => matchesPerformanceBand(t.percentage, "40to75")).length,
      gt75: list.filter((t) => matchesPerformanceBand(t.percentage, "gt75")).length,
      "100": list.filter((t) => matchesPerformanceBand(t.percentage, "100")).length,
      none: list.filter((t) => matchesPerformanceBand(t.percentage, "none")).length,
    } as Record<PerformanceBand, number>;
  }, [data]);

  function resetAttempt(attemptId: string, title: string) {
    toast.undo({
      text: `Reset attempt for "${title}".`,
      pendingKey: `attempt:${attemptId}`,
      onUndo: () => {},
      onCommit: async () => {
        const res = await api("POST", `/api/admin/attempts/${attemptId}/reset`);
        if (!res.ok) return { ok: false, error: errorMessage(res) };
        void load();
      },
      beacon: { url: `/api/admin/attempts/${attemptId}/reset`, method: "POST" },
    });
  }

  async function deleteStudent() {
    if (!data) return;
    const res = await api("DELETE", `/api/admin/students/${data.student.id}`);
    if (!res.ok) {
      toast(errorMessage(res), "error");
      return;
    }
    toast(`Deleted ${data.student.name}.`);
    router.replace("/admin/students");
  }

  if (loading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-9 w-64" />
        <Panel>
          <SkeletonRows rows={5} />
        </Panel>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="space-y-3">
        <ErrorText message={error || "Student not found."} />
        <Link href="/admin/students" className="text-sm font-medium text-brand-600 hover:underline">
          Back to all students
        </Link>
      </div>
    );
  }

  const { student, stats } = data;
  const subtitleParts = [
    student.email,
    student.rollNo ? `Roll ${student.rollNo}` : null,
    student.year ? formatYearLabel(student.year) : null,
    student.batch ? `Batch ${student.batch}` : null,
  ].filter(Boolean);

  return (
    <>
      <PageHeader
        back={{ href: "/admin/students", label: "All students" }}
        title={student.name}
        subtitle={subtitleParts.join(" · ")}
        action={
          <>
            <Button variant="primary" onClick={() => setAssignOpen(true)}>
              <Send className="h-4 w-4" /> Assign / Publish test
            </Button>
            <Button small variant="ghost" onClick={deleteStudent} className="text-red-600 hover:bg-red-50 hover:text-red-700">
              <Trash2 className="h-3.5 w-3.5" /> Delete
            </Button>
          </>
        }
      />

      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_320px]">
        {/* Left: Test history & performance filter */}
        <Panel icon={BookOpen} title="Tests & performance" description="Every test assigned or attempted by this student.">
          <div className="mb-4 flex flex-wrap items-center gap-3">
            <div className="relative min-w-[220px] flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                className="input-base h-10 pl-9"
                placeholder="Search test title..."
                value={q}
                onChange={(e) => setQ(e.target.value)}
                aria-label="Search tests"
              />
            </div>
          </div>

          <div className="mb-5 flex flex-wrap gap-1.5" role="tablist" aria-label="Filter test history by score band">
            {PERFORMANCE_BANDS.map((b) => {
              const active = band === b.key;
              return (
                <button
                  key={b.key}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setBand(b.key)}
                  className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition ${
                    active ? "bg-slate-900 text-white" : "bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50"
                  }`}
                >
                  {b.label}
                  <span className={`rounded-full px-1.5 font-mono text-[11px] ${active ? "bg-white/20 text-white" : "bg-slate-100 text-slate-500"}`}>
                    {bandCounts[b.key]}
                  </span>
                </button>
              );
            })}
          </div>

          {filteredTests.length === 0 ? (
            <Empty
              icon={BookOpen}
              title={data.tests.length === 0 ? "No tests yet" : "No tests match these filters"}
              text={data.tests.length === 0 ? "Assign this student to a test using the button above." : "Try clearing your search or choosing All."}
            />
          ) : (
            <div className="space-y-3">
              {filteredTests.map((t, i) => {
                const status = attemptLabel(t);
                return (
                  <SpringIn
                    key={t.testId}
                    delay={Math.min(i, 8) * 0.03}
                    className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0 flex-1 basis-56">
                        <div className="flex flex-wrap items-center gap-2">
                          <Link href={`/admin/tests/${t.testId}`} className="truncate font-semibold text-slate-900 hover:text-brand-600">
                            {t.title}
                          </Link>
                          <Badge tone={status.tone}>{status.text}</Badge>
                          {t.violationCount > 0 && (
                            <Badge tone="amber">
                              <ShieldAlert className="h-3 w-3" /> {t.violationCount} warnings
                            </Badge>
                          )}
                        </div>
                        <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500">
                          <span>{t.questionCount} questions</span>
                          <span>{t.totalMarks} marks</span>
                          <span className="flex items-center gap-1">
                            <Clock className="h-3.5 w-3.5" /> {fmtDuration(t.timeTakenSec)}
                          </span>
                          {t.submittedAt && <span>Submitted {formatDate(t.submittedAt)}</span>}
                        </div>
                      </div>

                      {t.percentage !== null ? (
                        <div className="flex shrink-0 items-center gap-2.5">
                          <span className="font-mono text-sm font-semibold text-slate-800">
                            {t.score}/{t.totalMarks}
                          </span>
                          <Badge tone={bandBadgeTone(t.percentage)}>{t.percentage}%</Badge>
                        </div>
                      ) : (
                        <Badge tone="gray">{t.attemptStatus === "IN_PROGRESS" ? "Active" : "Pending"}</Badge>
                      )}
                    </div>

                    {t.percentage !== null && (
                      <div className="mt-3 h-2 overflow-hidden rounded-full bg-slate-100">
                        <div className={`h-full rounded-full ${bandBarClass(t.percentage)}`} style={{ width: `${t.percentage}%` }} />
                      </div>
                    )}

                    <div className="mt-3 flex flex-wrap items-center justify-end gap-2 border-t border-slate-100 pt-2.5">
                      <LinkButton small href={`/admin/tests/${t.testId}/results`} className="mr-auto">
                        <BarChart3 className="h-3.5 w-3.5" /> View test results
                      </LinkButton>
                      {t.attemptId && (
                        <Button small variant="ghost" onClick={() => resetAttempt(t.attemptId!, t.title)}>
                          <RotateCcw className="h-3.5 w-3.5" /> Reset attempt
                        </Button>
                      )}
                    </div>
                  </SpringIn>
                );
              })}
            </div>
          )}
        </Panel>

        {/* Right: Sticky student performance summary */}
        <aside className="space-y-4 xl:sticky xl:top-6">
          <Panel icon={BarChart3} title="Performance summary" className="border-brand-200/80 bg-gradient-to-b from-brand-50/40 to-white">
            <div className="flex items-center gap-4">
              <Avatar name={student.name} size={48} />
              <div className="min-w-0">
                <p className="truncate font-semibold text-slate-900">{student.name}</p>
                {student.batch ? <Badge tone="blue">{student.batch}</Badge> : <span className="text-xs text-slate-400">No batch</span>}
              </div>
            </div>

            <div className="mt-5 grid grid-cols-2 gap-3">
              <div className="rounded-xl border border-slate-200/80 bg-white p-3">
                <p className="label-mono text-slate-400">Average</p>
                <p className="mt-1 font-mono text-2xl font-bold text-slate-900">
                  {stats.avgPct === null ? "-" : <CountUp value={stats.avgPct} suffix="%" />}
                </p>
              </div>
              <div className="rounded-xl border border-slate-200/80 bg-white p-3">
                <p className="label-mono text-slate-400">Best score</p>
                <p className="mt-1 font-mono text-2xl font-bold text-slate-900">
                  {stats.bestPct === null ? "-" : <CountUp value={stats.bestPct} suffix="%" />}
                </p>
              </div>
              <div className="rounded-xl border border-slate-200/80 bg-white p-3">
                <p className="label-mono text-slate-400">Completed</p>
                <p className="mt-1 font-mono text-lg font-bold text-slate-900">
                  {stats.completedCount} / {stats.assignedCount}
                </p>
              </div>
              <div className="rounded-xl border border-slate-200/80 bg-white p-3">
                <p className="label-mono text-slate-400">100% scores</p>
                <p className="mt-1 flex items-center gap-1.5 font-mono text-lg font-bold text-emerald-700">
                  <Award className="h-4 w-4 text-emerald-500" /> {stats.perfectCount}
                </p>
              </div>
            </div>

            <dl className="mt-4 space-y-2 border-t border-slate-200/70 pt-4 text-xs">
              <div className="flex justify-between gap-2">
                <dt className="text-slate-500">Roll number</dt>
                <dd className="font-mono font-medium text-slate-800">{student.rollNo ?? "-"}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-slate-500">Login credentials</dt>
                <dd className="font-medium text-slate-800">
                  {[student.rollNo ? "Roll no" : null, student.hasDob ? "DOB" : null, student.hasPassword ? "Password" : null]
                    .filter(Boolean)
                    .join(" · ") || "None"}
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-slate-500">Registered</dt>
                <dd className="text-slate-700">{formatDate(student.createdAt)}</dd>
              </div>
            </dl>

            <div className="mt-4 pt-2">
              {stats.avgPct !== null && stats.avgPct < 40 ? (
                <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-red-600" />
                  <span>Overall average is below 40%. Consider assigning a practice test.</span>
                </div>
              ) : stats.avgPct !== null ? (
                <div className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
                  <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
                  <span>Meeting passing benchmark (≥40%).</span>
                </div>
              ) : null}
            </div>
          </Panel>
        </aside>
      </div>

      <AssignTestModal
        open={assignOpen}
        onClose={() => setAssignOpen(false)}
        studentIds={[student.id]}
        summaryLabel={student.name}
        onAssigned={() => void load()}
      />
    </>
  );
}
