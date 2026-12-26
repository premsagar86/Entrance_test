"use client";

import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowRight,
  Award,
  BookOpen,
  CheckCircle2,
  ChevronRight,
  Download,
  FolderOpen,
  GraduationCap,
  Layers,
  Pencil,
  Plus,
  Search,
  Send,
  Trash2,
  TrendingUp,
  Upload,
  Users,
  X,
} from "lucide-react";
import { api, errorMessage, peekApi, postText, prefetchApi } from "@/lib/client-api";
import {
  ACADEMIC_YEARS,
  UNASSIGNED_SECTION_VALUE,
  formatSectionLabel,
  formatYearLabel,
  parseNumericYear,
  type YearFilterValue,
} from "@/lib/academic-years";
import { PERFORMANCE_BANDS, bandBadgeTone, bandBarClass, type PerformanceBand } from "@/lib/performance-bands";
import {
  Avatar,
  Badge,
  Button,
  Empty,
  FieldError,
  LinkButton,
  PageHeader,
  Panel,
  Select,
  SkeletonRows,
  formatDate,
} from "@/components/admin";
import { AssignTestModal, type SimpleTestOption } from "@/components/AssignTestModal";
import { CountUp, Expand, SpringIn } from "@/components/motion";
import { Modal } from "@/components/Modal";
import { usePendingActions, useToast } from "@/components/Toast";
import { ErrorText, Field, InfoText } from "@/components/ui";

interface StudentRow {
  id: string;
  email: string | null;
  name: string;
  rollNo: string | null;
  year: number | null;
  batch: string | null;
  hasDob?: boolean;
  hasPassword?: boolean;
  createdAt: string;
  testsCompleted: number;
  avgPct: number | null;
  bestPct: number | null;
  lastSubmittedAt: string | null;
}

interface SectionHierarchyItem {
  batch: string;
  studentCount: number;
  withAttempts: number;
  avgPct: number | null;
  passRate: number | null;
}

interface StudentSectionsResponse {
  yearCounts: {
    all: number;
    y1: number;
    y2: number;
    y3: number;
    y4: number;
    unassigned: number;
  };
  sections: SectionHierarchyItem[];
}

interface BandCounts {
  all: number;
  lt40: number;
  b40to75: number;
  gt75: number;
  p100: number;
  none: number;
}

interface StudentsResponse {
  items: StudentRow[];
  total: number;
  page: number;
  bandCounts?: BandCounts;
  summary?: {
    matched: number;
    withAttempts: number;
    avgPct: number | null;
    passRate: number | null;
    perfectCount: number;
  };
}

interface ImportResult {
  created: number;
  skippedExisting: number;
  rejected?: number;
  errors: { row: number; error: string }[];
}

type SortKey = "recent" | "avgDesc" | "avgAsc" | "testsDesc" | "name";

const PAGE_SIZE = 50;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const BAND_ACTIVE_STYLE: Record<PerformanceBand, string> = {
  all: "bg-slate-900 text-white",
  lt40: "bg-red-600 text-white",
  "40to75": "bg-amber-500 text-white",
  gt75: "bg-brand-600 text-white",
  "100": "bg-emerald-600 text-white",
  none: "bg-slate-700 text-white",
};

function countForBand(counts: BandCounts | undefined, band: PerformanceBand): number {
  if (!counts) return 0;
  if (band === "all") return counts.all;
  if (band === "lt40") return counts.lt40;
  if (band === "40to75") return counts.b40to75;
  if (band === "gt75") return counts.gt75;
  if (band === "100") return counts.p100;
  return counts.none;
}

function validate(
  f: { email: string; name: string; dob: string; rollNo: string; batch: string; clearDob?: boolean },
  requireDob: boolean,
  hasExistingDob: boolean,
  hasExistingPassword: boolean,
) {
  const e: Record<string, string> = {};
  if (f.email.trim() && !EMAIL_RE.test(f.email.trim())) e.email = "Enter a valid email address.";
  if (!f.name.trim()) e.name = "Name is required.";
  if (requireDob && !f.rollNo.trim()) e.rollNo = "Roll number is required.";
  else if (f.rollNo.length > 40) e.rollNo = "Roll number is too long.";
  if (requireDob && !f.batch.trim()) e.batch = "Section is required.";
  else if (f.batch.trim().length > 60) e.batch = "Section is too long.";
  if (requireDob && !f.dob) e.dob = "Date of birth is required.";
  else if (f.dob && new Date(f.dob) > new Date()) e.dob = "Date of birth cannot be in the future.";
  if (!requireDob && !f.rollNo.trim() && !hasExistingPassword && (f.clearDob || (!hasExistingDob && !f.dob))) {
    e.rollNo = "Roll number is required when no date of birth is set.";
  }
  return e;
}

export default function StudentsPage() {
  const [page, setPage] = useState(1);
  const [q, setQ] = useState("");
  const [query, setQuery] = useState("");
  const [yearFilter, setYearFilter] = useState<YearFilterValue>("");
  const [showYearRoster, setShowYearRoster] = useState(false);
  const [batchFilter, setBatchFilter] = useState("");
  const [band, setBand] = useState<PerformanceBand>("all");
  const [testFilter, setTestFilter] = useState("");
  const [sort, setSort] = useState<SortKey>("recent");

  const initialCache = peekApi<StudentsResponse>("/api/admin/students?page=1&q=&year=&batch=&band=all&testId=&sort=recent");
  const [items, setItems] = useState<StudentRow[]>(() => initialCache?.data.items ?? []);
  const [total, setTotal] = useState(() => initialCache?.data.total ?? 0);
  const [bandCounts, setBandCounts] = useState<BandCounts | undefined>(() => initialCache?.data.bandCounts);
  const [summary, setSummary] = useState<StudentsResponse["summary"]>(() => initialCache?.data.summary);
  const [sectionsData, setSectionsData] = useState<StudentSectionsResponse | null>(
    () => peekApi<StudentSectionsResponse>("/api/admin/students/sections?year=&testId=")?.data ?? null,
  );
  const [sectionsLoading, setSectionsLoading] = useState(false);

  const [batches, setBatches] = useState<string[]>(() => peekApi<{ items: { name: string }[] }>("/api/admin/batches")?.data.items.map((b) => b.name) ?? []);
  const [tests, setTests] = useState<SimpleTestOption[]>(() => peekApi<{ items: SimpleTestOption[] }>("/api/admin/tests")?.data.items ?? []);
  const [loading, setLoading] = useState(() => !initialCache);
  const [error, setError] = useState("");

  const [adding, setAdding] = useState(false);
  const [importing, setImporting] = useState(false);
  const [editing, setEditing] = useState<StudentRow | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [assignModalOpen, setAssignModalOpen] = useState(false);

  const toast = useToast();
  const pending = usePendingActions();

  const numericYear = parseNumericYear(yearFilter);
  const showSectionsGrid = numericYear !== null && !batchFilter && !query && !showYearRoster;

  const listPath = useMemo(() => {
    const params = new URLSearchParams({
      page: String(page),
      q: query,
      year: yearFilter,
      batch: batchFilter,
      band,
      testId: testFilter,
      sort,
    });
    return `/api/admin/students?${params.toString()}`;
  }, [page, query, yearFilter, batchFilter, band, testFilter, sort]);

  const sectionsPath = useMemo(() => {
    const params = new URLSearchParams({
      year: yearFilter,
      testId: testFilter,
    });
    return `/api/admin/students/sections?${params.toString()}`;
  }, [yearFilter, testFilter]);

  const exportHref = useMemo(() => {
    const params = new URLSearchParams({
      q: query,
      year: yearFilter,
      batch: batchFilter,
      band,
      testId: testFilter,
      sort,
    });
    return `/api/admin/students/export?${params.toString()}`;
  }, [query, yearFilter, batchFilter, band, testFilter, sort]);

  const applyStudents = useCallback((res: Awaited<ReturnType<typeof api<StudentsResponse>>>) => {
    setLoading(false);
    if (!res.ok) return setError(errorMessage(res));
    setError("");
    setItems(res.data.items);
    setTotal(res.data.total);
    setBandCounts(res.data.bandCounts);
    setSummary(res.data.summary);
  }, []);

  const loadBatches = useCallback(async () => {
    const res = await api<{ items: { name: string }[] }>("GET", "/api/admin/batches");
    if (res.ok) setBatches(res.data.items.map((b) => b.name));
  }, []);

  const loadSections = useCallback(async () => {
    setSectionsLoading(true);
    const res = await api<StudentSectionsResponse>("GET", sectionsPath);
    setSectionsLoading(false);
    if (res.ok) setSectionsData(res.data);
  }, [sectionsPath]);

  const load = useCallback(async () => {
    setLoading(true);
    applyStudents(await api<StudentsResponse>("GET", listPath));
    void loadBatches();
    void loadSections();
  }, [listPath, applyStudents, loadBatches, loadSections]);

  useEffect(() => {
    let active = true;
    api<StudentsResponse>("GET", listPath).then((res) => {
      if (active) applyStudents(res);
    });
    return () => {
      active = false;
    };
  }, [listPath, applyStudents]);

  useEffect(() => {
    let active = true;
    api<StudentSectionsResponse>("GET", sectionsPath).then((res) => {
      if (!active) return;
      setSectionsLoading(false);
      if (res.ok) setSectionsData(res.data);
    });
    return () => {
      active = false;
    };
  }, [sectionsPath]);

  function selectYearTab(next: YearFilterValue) {
    setLoading(true);
    setSectionsLoading(true);
    setPage(1);
    setYearFilter(next);
    setBatchFilter("");
    setShowYearRoster(false);
    setSelectedIds(new Set());
  }

  function drillIntoSection(batch: string) {
    setLoading(true);
    setPage(1);
    setBatchFilter(batch);
    setShowYearRoster(false);
    setSelectedIds(new Set());
  }

  useEffect(() => {
    let active = true;
    api<{ items: { name: string }[] }>("GET", "/api/admin/batches").then((res) => {
      if (active && res.ok) setBatches(res.data.items.map((b) => b.name));
    });
    api<{ items: SimpleTestOption[] }>("GET", "/api/admin/tests").then((res) => {
      if (active && res.ok) setTests(res.data.items);
    });
    return () => {
      active = false;
    };
  }, []);

  // Debounce search.
  useEffect(() => {
    const t = setTimeout(() => {
      setPage(1);
      setQuery(q.trim());
    }, 280);
    return () => clearTimeout(t);
  }, [q]);

  function remove(student: StudentRow) {
    const idx = items.findIndex((x) => x.id === student.id);
    setItems((prev) => prev.filter((x) => x.id !== student.id));
    setTotal((t) => Math.max(0, t - 1));
    setSelectedIds((prev) => {
      const next = new Set(prev);
      next.delete(student.id);
      return next;
    });
    if (editing?.id === student.id) setEditing(null);
    toast.undo({
      text: `Deleted ${student.name}.`,
      pendingKey: `student:${student.id}`,
      onUndo: () => {
        setItems((prev) => {
          if (prev.some((x) => x.id === student.id)) return prev;
          const next = prev.slice();
          next.splice(idx < 0 ? next.length : Math.min(idx, next.length), 0, student);
          return next;
        });
        setTotal((t) => t + 1);
      },
      onCommit: async () => {
        const res = await api("DELETE", `/api/admin/students/${student.id}`);
        if (!res.ok) return { ok: false, error: errorMessage(res) };
      },
      beacon: { url: `/api/admin/students/${student.id}`, method: "DELETE" },
    });
  }

  const visibleItems = useMemo(() => items.filter((s) => !pending.has(`student:${s.id}`)), [items, pending]);
  const allVisibleSelected = visibleItems.length > 0 && visibleItems.every((s) => selectedIds.has(s.id));

  function toggleOne(id: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleAllVisible() {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (allVisibleSelected) {
        visibleItems.forEach((s) => next.delete(s.id));
      } else {
        visibleItems.forEach((s) => next.add(s.id));
      }
      return next;
    });
  }

  // Resolve target students for the "Assign & Publish Test" studio modal.
  const assignTargets = selectedIds.size > 0 ? Array.from(selectedIds) : visibleItems.map((s) => s.id);
  const effectiveBatch = batchFilter && batchFilter !== UNASSIGNED_SECTION_VALUE ? batchFilter : "";
  const hasGroupScope = Boolean(effectiveBatch) || numericYear !== null;
  const assignSummaryLabel =
    selectedIds.size > 0
      ? `${selectedIds.size} selected student${selectedIds.size === 1 ? "" : "s"}`
      : numericYear && effectiveBatch && band === "all" && !query
        ? `All ${formatYearLabel(numericYear)} · ${effectiveBatch} students`
        : effectiveBatch && band === "all" && !query
          ? `All students in ${effectiveBatch}`
          : numericYear && !effectiveBatch && band === "all" && !query
            ? `All ${formatYearLabel(numericYear)} students`
            : `${visibleItems.length} filtered student${visibleItems.length === 1 ? "" : "s"} on this page`;

  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const yearCounts = sectionsData?.yearCounts;
  const activeGroupLabel = [
    numericYear ? formatYearLabel(numericYear) : yearFilter === "unassigned" ? "Unassigned year" : null,
    batchFilter ? formatSectionLabel(batchFilter) : null,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <>
      <PageHeader
        title="Students"
        icon={GraduationCap}
        subtitle="Browse students by academic year and section, inspect performance, or assign and publish tests directly."
        action={
          <>
            <Button
              onClick={() => {
                setImporting((v) => !v);
                if (adding) setAdding(false);
              }}
            >
              <Upload className="h-4 w-4" /> {importing ? "Close CSV" : "Import CSV"}
            </Button>
            <LinkButton href={exportHref}>
              <Download className="h-4 w-4" /> Export CSV
            </LinkButton>
            <Button
              disabled={assignTargets.length === 0 && !hasGroupScope}
              onClick={() => setAssignModalOpen(true)}
            >
              <Send className="h-4 w-4" /> Assign / Publish test
            </Button>
            <Button
              variant="primary"
              onClick={() => {
                setAdding((v) => !v);
                if (importing) setImporting(false);
              }}
            >
              <Plus className={`h-4 w-4 transition-transform duration-300 ${adding ? "rotate-45" : ""}`} /> {adding ? "Close form" : "Add student"}
            </Button>
          </>
        }
      />

      <Expand open={adding}>
        <div className="pb-6">
          {adding && (
            <Panel icon={Plus} title="Add a student">
              <StudentForm
                batches={batches}
                defaultYear={numericYear ? String(numericYear) : ""}
                defaultBatch={effectiveBatch}
                onDone={() => {
                  setAdding(false);
                  void load();
                }}
                onCancel={() => setAdding(false)}
              />
            </Panel>
          )}
        </div>
      </Expand>

      <Expand open={importing}>
        <div className="pb-6">
          {importing && (
            <ImportPanel
              onDone={() => {
                setImporting(false);
                void load();
              }}
            />
          )}
        </div>
      </Expand>

      {/* Academic Year Navigation Tabs */}
      <div className="mb-5 flex flex-wrap items-center gap-2" role="tablist" aria-label="Filter students by academic year">
        {[
          { value: "" as YearFilterValue, label: "All Years", count: yearCounts?.all },
          { value: "1" as YearFilterValue, label: "1st Year", count: yearCounts?.y1 },
          { value: "2" as YearFilterValue, label: "2nd Year", count: yearCounts?.y2 },
          { value: "3" as YearFilterValue, label: "3rd Year", count: yearCounts?.y3 },
          { value: "4" as YearFilterValue, label: "4th Year", count: yearCounts?.y4 },
          ...(yearCounts && yearCounts.unassigned > 0
            ? [{ value: "unassigned" as YearFilterValue, label: "Unassigned Year", count: yearCounts.unassigned }]
            : []),
        ].map((tab) => {
          const active = yearFilter === tab.value;
          return (
            <button
              key={tab.value || "all"}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => selectYearTab(tab.value)}
              className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-sm font-semibold transition ${
                active
                  ? "bg-slate-900 text-white shadow-sm"
                  : "bg-white text-slate-700 ring-1 ring-slate-200 hover:bg-slate-50"
              }`}
            >
              <Layers className={`h-3.5 w-3.5 ${active ? "text-brand-300" : "text-slate-400"}`} />
              <span>{tab.label}</span>
              {tab.count !== undefined && (
                <span
                  className={`rounded-full px-2 py-0.5 font-mono text-[11px] ${
                    active ? "bg-white/15 text-white" : "bg-slate-100 text-slate-600"
                  }`}
                >
                  {tab.count}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Year / Batch & filter KPI summary */}
      {summary && (
        <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
          <SummaryCard icon={Users} label={activeGroupLabel ? `${activeGroupLabel}` : "Students matched"} value={summary.matched} tone="bg-brand-50 text-brand-600" />
          <SummaryCard
            icon={TrendingUp}
            label="Group average"
            value={summary.avgPct}
            suffix="%"
            fallback="-"
            tone="bg-orange-50 text-orange-600"
          />
          <SummaryCard
            icon={CheckCircle2}
            label="Pass rate (≥40%)"
            value={summary.passRate}
            suffix="%"
            fallback="-"
            tone="bg-emerald-50 text-emerald-600"
          />
          <SummaryCard icon={Award} label="100% scorers" value={summary.perfectCount} tone="bg-amber-50 text-amber-600" />
        </div>
      )}

      <Panel index={1}>
        {/* Breadcrumb navigation when scoped to a year or section */}
        {(yearFilter || batchFilter) && (
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200/80 bg-slate-50/70 px-3.5 py-2.5 text-sm">
            <nav aria-label="Year and section breadcrumb" className="flex flex-wrap items-center gap-1.5 text-slate-600">
              <button
                type="button"
                onClick={() => selectYearTab("")}
                className="font-medium hover:text-brand-600"
              >
                All Years
              </button>
              {yearFilter && (
                <>
                  <ChevronRight className="h-3.5 w-3.5 text-slate-400" />
                  <button
                    type="button"
                    onClick={() => selectYearTab(yearFilter)}
                    className={`font-medium ${!batchFilter && !showYearRoster ? "text-slate-900" : "hover:text-brand-600"}`}
                  >
                    {yearFilter === "unassigned" ? "Unassigned Year" : formatYearLabel(numericYear)}
                  </button>
                </>
              )}
              {batchFilter && (
                <>
                  <ChevronRight className="h-3.5 w-3.5 text-slate-400" />
                  <span className="font-semibold text-slate-900">{formatSectionLabel(batchFilter)}</span>
                </>
              )}
              {!batchFilter && showYearRoster && numericYear && (
                <>
                  <ChevronRight className="h-3.5 w-3.5 text-slate-400" />
                  <span className="font-semibold text-slate-900">All sections</span>
                </>
              )}
            </nav>

            <div className="flex flex-wrap items-center gap-2">
              {numericYear && batchFilter && (
                <Button small variant="ghost" onClick={() => selectYearTab(yearFilter)}>
                  <ArrowLeft className="h-3.5 w-3.5" /> Back to {formatYearLabel(numericYear)} sections
                </Button>
              )}
              {numericYear && !batchFilter && !query && (
                <Button
                  small
                  variant="ghost"
                  onClick={() => {
                    setPage(1);
                    setShowYearRoster((v) => !v);
                  }}
                >
                  {showYearRoster ? "Show section cards" : `View all ${formatYearLabel(numericYear)} students`}
                </Button>
              )}
            </div>
          </div>
        )}

        {/* Row 1: Search, Batch/Section, Test scope, Sort */}
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-[minmax(0,1fr)_180px_220px_170px]">
          <div className="relative min-w-0">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              className="input-base h-10 pl-10 pr-9"
              placeholder={numericYear ? `Search within ${formatYearLabel(numericYear)}...` : "Search name, email or roll no"}
              value={q}
              onChange={(e) => setQ(e.target.value)}
              aria-label="Search students"
            />
            {q && (
              <button
                type="button"
                onClick={() => setQ("")}
                aria-label="Clear search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-full p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <Select
            aria-label="Filter by batch"
            value={batchFilter}
            onChange={(e) => {
              setLoading(true);
              setPage(1);
              setBatchFilter(e.target.value);
              setShowYearRoster(false);
              setSelectedIds(new Set());
            }}
          >
            <option value="">All sections</option>
            {batches.map((b) => (
              <option key={b} value={b}>
                {b}
              </option>
            ))}
            <option value={UNASSIGNED_SECTION_VALUE}>No section assigned</option>
          </Select>

          <Select
            aria-label="Filter by test"
            value={testFilter}
            onChange={(e) => {
              setLoading(true);
              setPage(1);
              setTestFilter(e.target.value);
            }}
          >
            <option value="">All tests (Overall avg)</option>
            {tests.map((t) => (
              <option key={t.id} value={t.id}>
                {t.title}
              </option>
            ))}
          </Select>

          <Select
            aria-label="Sort students"
            value={sort}
            onChange={(e) => {
              setLoading(true);
              setPage(1);
              setSort(e.target.value as SortKey);
            }}
          >
            <option value="recent">Sort: Recently added</option>
            <option value="avgDesc">Sort: Highest avg %</option>
            <option value="avgAsc">Sort: Lowest avg %</option>
            <option value="testsDesc">Sort: Most tests</option>
            <option value="name">Sort: Name (A–Z)</option>
          </Select>
        </div>

        {showSectionsGrid ? (
          <div className="mt-5">
            {sectionsLoading && !sectionsData ? (
              <SkeletonRows rows={4} />
            ) : !sectionsData || sectionsData.sections.length === 0 ? (
              <Empty
                icon={FolderOpen}
                title={`No sections in ${formatYearLabel(numericYear)} yet`}
                text={`Add a student or import a CSV with year=${numericYear} to see ${formatYearLabel(numericYear)} sections here.`}
              />
            ) : (
              <div>
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm font-medium text-slate-700">
                    {sectionsData.sections.length} section{sectionsData.sections.length === 1 ? "" : "s"} in{" "}
                    <span className="font-semibold text-slate-900">{formatYearLabel(numericYear)}</span>
                  </p>
                  <p className="text-xs text-slate-500">Click any section card to view its students and test performance.</p>
                </div>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                  {sectionsData.sections.map((sec) => (
                    <button
                      key={sec.batch}
                      type="button"
                      onClick={() => drillIntoSection(sec.batch)}
                      className="group flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-4 text-left shadow-sm transition hover:border-brand-300 hover:shadow-md focus:outline-none focus:ring-2 focus:ring-brand-500"
                    >
                      <div>
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-2.5">
                            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand-50 font-mono text-xs font-bold text-brand-700">
                              {sec.batch === UNASSIGNED_SECTION_VALUE ? "—" : sec.batch.slice(0, 3)}
                            </span>
                            <div>
                              <h3 className="text-base font-semibold text-slate-900 group-hover:text-brand-600">
                                {formatSectionLabel(sec.batch)}
                              </h3>
                              <p className="text-xs text-slate-500">
                                {sec.studentCount} student{sec.studentCount === 1 ? "" : "s"}
                              </p>
                            </div>
                          </div>
                          <ArrowRight className="h-4 w-4 shrink-0 text-slate-300 transition-transform group-hover:translate-x-0.5 group-hover:text-brand-600" />
                        </div>

                        <div className="mt-4">
                          {sec.avgPct === null ? (
                            <div className="flex items-center justify-between text-xs text-slate-400">
                              <span>Average score</span>
                              <Badge tone="gray">No tests yet</Badge>
                            </div>
                          ) : (
                            <>
                              <div className="mb-1.5 flex items-center justify-between text-xs">
                                <span className="text-slate-500">
                                  Avg ({sec.withAttempts}/{sec.studentCount} tested)
                                </span>
                                <Badge tone={bandBadgeTone(sec.avgPct)}>{sec.avgPct}%</Badge>
                              </div>
                              <div className="h-1.5 overflow-hidden rounded-full bg-slate-100">
                                <div className={`h-full rounded-full ${bandBarClass(sec.avgPct)}`} style={{ width: `${sec.avgPct}%` }} />
                              </div>
                            </>
                          )}
                        </div>
                      </div>

                      <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-2.5 text-xs text-slate-500">
                        <span>{sec.passRate === null ? "No graded scores" : `Pass rate ${sec.passRate}%`}</span>
                        <span className="font-semibold text-brand-600">Open section</span>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        ) : (
          <>

        {/* Row 2: Performance band pills */}
        <div className="mt-4 flex flex-wrap items-center gap-1.5" role="tablist" aria-label="Filter students by performance">
          {PERFORMANCE_BANDS.map((b) => {
            const active = band === b.key;
            const count = countForBand(bandCounts, b.key);
            return (
              <button
                key={b.key}
                type="button"
                role="tab"
                title={b.description}
                aria-selected={active}
                onClick={() => {
                  setLoading(true);
                  setPage(1);
                  setBand(b.key);
                  setSelectedIds(new Set());
                }}
                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition ${
                  active ? BAND_ACTIVE_STYLE[b.key] : "bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50"
                }`}
              >
                {b.label}
                <span className={`rounded-full px-1.5 font-mono text-[11px] ${active ? "bg-white/20 text-white" : "bg-slate-100 text-slate-500"}`}>
                  {count}
                </span>
              </button>
            );
          })}
        </div>

        {/* Selection / quick test-publish bar */}
        {selectedIds.size > 0 && (
          <SpringIn className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-brand-200 bg-brand-50/70 px-4 py-2.5 text-sm">
            <span className="font-medium text-brand-900">
              {selectedIds.size} student{selectedIds.size === 1 ? "" : "s"} selected
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <Button small variant="primary" onClick={() => setAssignModalOpen(true)}>
                <BookOpen className="h-3.5 w-3.5" /> Assign / Publish test
              </Button>
              <Button small variant="ghost" onClick={() => setSelectedIds(new Set())}>
                Clear selection
              </Button>
            </div>
          </SpringIn>
        )}

        {error && (
          <div className="mt-4">
            <ErrorText message={error} />
          </div>
        )}

        <div className="mt-4">
          {loading && visibleItems.length === 0 ? (
            <SkeletonRows rows={6} />
          ) : visibleItems.length === 0 ? (
            <Empty
              icon={GraduationCap}
              title={query || batchFilter || band !== "all" || testFilter ? "No students match these filters" : "No students yet"}
              text={query || batchFilter || band !== "all" || testFilter ? "Try clearing your batch, search, or performance filter." : "Add a student, import a CSV, or let students self-sign up."}
            />
          ) : (
            <>
              {/* Mobile cards */}
              <div className="mb-3 flex items-center justify-between xl:hidden">
                <label className="flex items-center gap-2 text-xs font-medium text-slate-600">
                  <input
                    type="checkbox"
                    checked={allVisibleSelected}
                    onChange={toggleAllVisible}
                    className="h-4 w-4 rounded border-slate-300 text-brand-600 focus:ring-brand-500"
                  />
                  Select all on page
                </label>
                <span className="font-mono text-xs text-slate-400">{total} total</span>
              </div>

              <div className={`space-y-3 transition-opacity xl:hidden ${loading ? "opacity-60" : ""}`}>
                {visibleItems.map((s) => (
                  <div key={s.id} className="rounded-xl border border-slate-200 bg-slate-50/40 p-3.5">
                    <div className="flex items-start gap-3">
                      <input
                        type="checkbox"
                        checked={selectedIds.has(s.id)}
                        onChange={() => toggleOne(s.id)}
                        aria-label={`Select ${s.name}`}
                        className="mt-2 h-4 w-4 shrink-0 rounded border-slate-300 text-brand-600 focus:ring-brand-500"
                      />
                      <Avatar name={s.name} />
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <Link
                            href={`/admin/students/${s.id}`}
                            onMouseEnter={() => prefetchApi(`/api/admin/students/${s.id}/performance`)}
                            className="truncate font-semibold text-slate-900 hover:text-brand-600"
                          >
                            {s.name}
                          </Link>
                          <Badge tone={bandBadgeTone(s.avgPct)}>
                            {s.avgPct === null ? "No tests" : `${s.avgPct}%`}
                          </Badge>
                        </div>
                        {s.email ? <p className="truncate text-xs text-slate-500">{s.email}</p> : null}
                        <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                          {s.rollNo && <span className="font-mono">Roll {s.rollNo}</span>}
                          {s.year && <Badge tone="gray">{formatYearLabel(s.year, true)}</Badge>}
                          {s.batch && <Badge tone="blue">{s.batch}</Badge>}
                          <span className="font-mono">{s.testsCompleted} test{s.testsCompleted === 1 ? "" : "s"}</span>
                        </div>
                        {s.avgPct !== null && (
                          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-200">
                            <div className={`h-full rounded-full ${bandBarClass(s.avgPct)}`} style={{ width: `${s.avgPct}%` }} />
                          </div>
                        )}
                      </div>
                    </div>
                    <div className="mt-3 flex flex-wrap items-center justify-end gap-2 border-t border-slate-200/70 pt-2.5">
                      <LinkButton
                        small
                        href={`/admin/students/${s.id}`}
                        onMouseEnter={() => prefetchApi(`/api/admin/students/${s.id}/performance`)}
                        className="mr-auto"
                      >
                        Performance <ArrowRight className="h-3.5 w-3.5" />
                      </LinkButton>
                      <Button small variant="ghost" onClick={() => setEditing(s)}>
                        <Pencil className="h-3.5 w-3.5" /> Edit
                      </Button>
                      <Button small variant="ghost" onClick={() => remove(s)} className="text-red-600 hover:bg-red-50 hover:text-red-700">
                        <Trash2 className="h-3.5 w-3.5" /> Delete
                      </Button>
                    </div>
                  </div>
                ))}
              </div>

              {/* Desktop table */}
              <div className={`hidden overflow-x-auto transition-opacity xl:block ${loading ? "opacity-60" : ""}`}>
                <table className="tbl min-w-[780px]">
                  <thead>
                    <tr>
                      <th className="w-10">
                        <input
                          type="checkbox"
                          checked={allVisibleSelected}
                          onChange={toggleAllVisible}
                          aria-label="Select all students on page"
                          className="h-4 w-4 rounded border-slate-300 text-brand-600 focus:ring-brand-500"
                        />
                      </th>
                      <th>Student</th>
                      <th>Roll no</th>
                      <th>Year &amp; Batch</th>
                      <th>Tests</th>
                      <th>{testFilter ? "Test Score %" : "Average %"}</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {visibleItems.map((s) => (
                      <tr key={s.id} className="group">
                        <td>
                          <input
                            type="checkbox"
                            checked={selectedIds.has(s.id)}
                            onChange={() => toggleOne(s.id)}
                            aria-label={`Select ${s.name}`}
                            className="h-4 w-4 rounded border-slate-300 text-brand-600 focus:ring-brand-500"
                          />
                        </td>
                        <td>
                          <Link
                            href={`/admin/students/${s.id}`}
                            onMouseEnter={() => prefetchApi(`/api/admin/students/${s.id}/performance`)}
                            className="flex items-center gap-3"
                          >
                            <Avatar name={s.name} />
                            <div className="min-w-0">
                              <p className="truncate font-medium text-slate-900 group-hover:text-brand-600">{s.name}</p>
                              {s.email ? <p className="truncate text-xs text-slate-500">{s.email}</p> : null}
                            </div>
                          </Link>
                        </td>
                        <td className="font-mono text-xs text-slate-600">{s.rollNo ?? <span className="text-slate-300">-</span>}</td>
                        <td>
                          {s.year || s.batch ? (
                            <div className="flex flex-wrap items-center gap-1.5">
                              {s.year && <Badge tone="gray">{formatYearLabel(s.year, true)}</Badge>}
                              {s.batch && <Badge tone="blue">{s.batch}</Badge>}
                            </div>
                          ) : (
                            <span className="text-slate-300">-</span>
                          )}
                        </td>
                        <td className="font-mono text-xs text-slate-700">
                          {s.testsCompleted}
                          {s.lastSubmittedAt ? <span className="block whitespace-nowrap text-[11px] text-slate-400">{formatDate(s.lastSubmittedAt)}</span> : null}
                        </td>
                        <td>
                          {s.avgPct === null ? (
                            <Badge tone="gray">No tests</Badge>
                          ) : (
                            <div className="flex min-w-[140px] items-center gap-2.5">
                              <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-100">
                                <div className={`h-full rounded-full ${bandBarClass(s.avgPct)}`} style={{ width: `${s.avgPct}%` }} />
                              </div>
                              <Badge tone={bandBadgeTone(s.avgPct)}>{s.avgPct}%</Badge>
                            </div>
                          )}
                        </td>
                        <td className="text-right">
                          <div className="inline-flex items-center gap-1.5">
                            <LinkButton
                              small
                              href={`/admin/students/${s.id}`}
                              onMouseEnter={() => prefetchApi(`/api/admin/students/${s.id}/performance`)}
                            >
                              Tests <ArrowRight className="h-3.5 w-3.5" />
                            </LinkButton>
                            <Button small variant="ghost" onClick={() => setEditing(s)}>
                              <Pencil className="h-3.5 w-3.5" />
                            </Button>
                            <Button small variant="ghost" onClick={() => remove(s)} className="text-red-600 hover:bg-red-50 hover:text-red-700" aria-label={`Delete ${s.name}`}>
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>

        {pages > 1 && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-sm text-slate-500">
            <span>
              Page {page} of {pages} ({total} students)
            </span>
            <div className="flex gap-2">
              <Button small disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
                Previous
              </Button>
              <Button small disabled={page >= pages} onClick={() => setPage((p) => p + 1)}>
                Next
              </Button>
            </div>
          </div>
        )}
          </>
        )}
      </Panel>

      <Modal open={editing !== null} onClose={() => setEditing(null)} label="Edit student" className="max-w-xl">
        {editing && (
          <div>
            <div className="mb-4 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-50 text-brand-600">
                  <Pencil className="h-4 w-4" />
                </span>
                <div>
                  <h2 className="text-lg font-semibold text-slate-900">Edit student</h2>
                  <p className="text-xs text-slate-500">{editing.email ?? (editing.rollNo ? `Roll ${editing.rollNo}` : "Student")}</p>
                </div>
              </div>
              <button
                type="button"
                aria-label="Close"
                onClick={() => setEditing(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <StudentForm
              key={editing.id}
              initial={editing}
              batches={batches}
              onDone={() => {
                setEditing(null);
                void load();
              }}
              onCancel={() => setEditing(null)}
            />
          </div>
        )}
      </Modal>

      <AssignTestModal
        open={assignModalOpen}
        onClose={() => setAssignModalOpen(false)}
        studentIds={assignTargets}
        batchLabel={selectedIds.size === 0 && effectiveBatch ? effectiveBatch : undefined}
        yearFilter={selectedIds.size === 0 ? numericYear : undefined}
        summaryLabel={assignSummaryLabel}
        onAssigned={() => {
          setSelectedIds(new Set());
          void load();
        }}
      />
    </>
  );
}

function SummaryCard({
  icon: Icon,
  label,
  value,
  suffix = "",
  fallback = "0",
  tone,
}: {
  icon: typeof Users;
  label: string;
  value: number | null | undefined;
  suffix?: string;
  fallback?: string;
  tone: string;
}) {
  return (
    <div className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
      <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${tone}`}>
        <Icon className="h-5 w-5" />
      </span>
      <div className="min-w-0">
        <p className="font-mono text-xl font-bold leading-none text-slate-900">
          {value === null || value === undefined ? fallback : <CountUp value={Math.round(value * 10) / 10} suffix={suffix} />}
        </p>
        <p className="mt-1 truncate text-xs text-slate-500">{label}</p>
      </div>
    </div>
  );
}

function StudentForm({
  initial,
  batches,
  defaultYear,
  defaultBatch,
  onDone,
  onCancel,
}: {
  initial?: StudentRow;
  batches: string[];
  defaultYear?: string;
  defaultBatch?: string;
  onDone: () => void;
  onCancel: () => void;
}) {
  const toast = useToast();
  const batchListId = useId();
  const isEdit = Boolean(initial);
  const hasExistingDob = initial?.hasDob ?? true;
  const hasExistingPassword = initial?.hasPassword ?? false;
  const [f, setF] = useState({
    email: initial?.email ?? "",
    name: initial?.name ?? "",
    rollNo: initial?.rollNo ?? "",
    dob: "",
    clearDob: false,
    year: initial?.year ? String(initial.year) : defaultYear ?? "",
    batch: initial?.batch ?? defaultBatch ?? "",
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [serverError, setServerError] = useState("");
  const [busy, setBusy] = useState(false);
  const set = (k: "email" | "name" | "rollNo" | "dob" | "batch") => (e: React.ChangeEvent<HTMLInputElement>) =>
    setF({ ...f, [k]: e.target.value, ...(k === "dob" && e.target.value ? { clearDob: false } : {}) });

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const v = validate(f, !isEdit, hasExistingDob, hasExistingPassword);
    setErrors(v);
    if (Object.keys(v).length) return;
    setBusy(true);
    setServerError("");
    const yearNum = f.year ? Number(f.year) : null;
    const payload = {
      name: f.name.trim(),
      ...(isEdit
        ? {
            email: f.email.trim() || null,
            rollNo: f.rollNo.trim() || null,
            year: yearNum,
            batch: f.batch.trim() || null,
            ...(f.clearDob ? { dob: null } : f.dob ? { dob: f.dob } : {}),
          }
        : {
            rollNo: f.rollNo.trim(),
            dob: f.dob,
            batch: f.batch.trim(),
            ...(yearNum ? { year: yearNum } : {}),
          }),
    };
    const res = isEdit
      ? await api("PATCH", `/api/admin/students/${initial!.id}`, payload)
      : await api<{ id: string }>("POST", "/api/admin/students", payload);
    setBusy(false);
    if (!res.ok) return setServerError(errorMessage(res));
    toast(isEdit ? `${f.name.trim()} updated.` : `${f.name.trim()} was added.`);
    onDone();
  }

  return (
    <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2" noValidate>
      <div>
        <Field label="Full name" data-autofocus={isEdit || undefined} value={f.name} onChange={set("name")} maxLength={120} />
        <FieldError message={errors.name} />
      </div>
      <div>
        <Field label="Roll number" value={f.rollNo} onChange={set("rollNo")} maxLength={40} />
        <FieldError message={errors.rollNo} />
      </div>
      <div>
        <Field
          label={isEdit ? "New date of birth (optional)" : "Date of birth"}
          type="date"
          value={f.dob}
          onChange={set("dob")}
          max={new Date().toISOString().slice(0, 10)}
          hint={
            isEdit
              ? hasExistingDob
                ? "DOB is currently set. Leave blank to keep it."
                : "No DOB set yet (roll number / password login)."
              : undefined
          }
        />
        <FieldError message={errors.dob} />
        {isEdit && hasExistingDob && (
          <label className="mt-2 flex cursor-pointer items-center gap-2 text-xs text-slate-600">
            <input
              type="checkbox"
              checked={f.clearDob}
              disabled={(!f.rollNo.trim() && !hasExistingPassword) || Boolean(f.dob)}
              onChange={(e) => setF({ ...f, clearDob: e.target.checked })}
              className="h-3.5 w-3.5 rounded border-slate-300 text-brand-600 focus:ring-brand-500 disabled:opacity-50"
            />
            <span>Clear DOB {!f.rollNo.trim() && !hasExistingPassword ? "(requires roll number)" : ""}</span>
          </label>
        )}
      </div>
      <div>
        <Field
          label="Section"
          list={batchListId}
          value={f.batch}
          onChange={set("batch")}
          maxLength={60}
          placeholder="e.g. CSE-A"
          hint="Used to organize students and assign tests."
        />
        <FieldError message={errors.batch} />
        <datalist id={batchListId}>
          {batches.map((b) => (
            <option key={b} value={b} />
          ))}
        </datalist>
      </div>
      <div>
        <Select
          label="Academic year (optional)"
          value={f.year}
          onChange={(e) => setF({ ...f, year: e.target.value })}
        >
          <option value="">Not specified</option>
          {ACADEMIC_YEARS.map((y) => (
            <option key={y.value} value={y.value}>
              {y.label}
            </option>
          ))}
        </Select>
      </div>
      {isEdit && (
        <div>
          <Field label="Email (optional)" type="email" value={f.email} onChange={set("email")} maxLength={254} />
          <FieldError message={errors.email} />
        </div>
      )}
      <div className="space-y-3 sm:col-span-2">
        <ErrorText message={serverError} />
        <div className="flex flex-wrap gap-2">
          <Button type="submit" variant="primary" busy={busy}>
            {isEdit ? "Save changes" : "Save student"}
          </Button>
          <Button type="button" onClick={onCancel}>
            Cancel
          </Button>
        </div>
      </div>
    </form>
  );
}

const TEMPLATE = "name,roll_no,dob,section\nAsha Verma,2024-001,2006-04-18,CSE-A\n";

function ImportPanel({ onDone }: { onDone: () => void }) {
  const toast = useToast();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<ImportResult | null>(null);

  async function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    setResult(null);
    setError("");
    if (!file) return;
    if (!/\.csv$/i.test(file.name)) return setError("Please choose a .csv file.");
    if (file.size > 1_000_000) return setError("File is larger than 1 MB.");
    setBusy(true);
    const res = await postText<ImportResult>("/api/admin/students/import", await file.text());
    setBusy(false);
    if (!res.ok) return setError(errorMessage(res));
    setResult(res.data);
    toast(`Import finished: ${res.data.created} added, ${res.data.skippedExisting} skipped.`);
    onDone();
  }

  function downloadTemplate() {
    const url = URL.createObjectURL(new Blob([TEMPLATE], { type: "text/csv" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "students-template.csv";
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <Panel
      index={1}
      icon={Upload}
      title="Import from CSV"
      description="Columns: name, roll_no (or rollNo), dob (YYYY-MM-DD or DD-MM-YYYY), section (or batch). Optional: year (1-4), email. Up to 2000 rows."
    >
      <div className="flex flex-wrap gap-2">
        <input ref={input} type="file" accept=".csv,text/csv" className="hidden" onChange={onFile} />
        <Button busy={busy} onClick={() => input.current?.click()}>
          <Upload className="h-4 w-4" /> Choose CSV
        </Button>
        <Button variant="ghost" onClick={downloadTemplate}>
          <Download className="h-4 w-4" /> Download template
        </Button>
      </div>
      <div className="mt-4 space-y-3">
        <ErrorText message={error} />
        {result &&
          (() => {
            const rejected = result.rejected ?? result.errors.length;
            return (
              <SpringIn className="space-y-3">
                <InfoText message={`${result.created} added, ${result.skippedExisting} already existed${rejected ? `, ${rejected} rows rejected` : ""}.`} />
                {result.errors.length > 0 && (
                  <ul className="max-h-40 overflow-y-auto rounded-lg bg-slate-100 p-3 text-xs text-slate-600">
                    {rejected > result.errors.length && (
                      <li className="mb-1 font-medium text-slate-700">Showing first {result.errors.length} of {rejected} rejected rows:</li>
                    )}
                    {result.errors.map((er) => (
                      <li key={er.row}>
                        Row {er.row}: {er.error}
                      </li>
                    ))}
                  </ul>
                )}
              </SpringIn>
            );
          })()}
      </div>
    </Panel>
  );
}
