"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import {
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  ListChecks,
  Plus,
  Rocket,
  Save,
  Send,
  Settings2,
  ShieldCheck,
  ShieldOff,
  Trash2,
  UserPlus,
  Users,
} from "lucide-react";
import { api, errorMessage, peekApi, prefetchApi } from "@/lib/client-api";
import { notifyLiveUpdate } from "@/lib/live-updates";
import { getPublishReadiness, validateTestSettings, type TestSettingsValues } from "@/lib/test-form";
import { Badge, Button, Empty, LinkButton, PageHeader, Panel, Skeleton, SkeletonRows, fromLocalInput, toLocalInput } from "@/components/admin";
import { BatchAudiencePicker, type AudienceSelection } from "@/components/BatchAudiencePicker";
import { BulkAnswerKey } from "@/components/BulkAnswerKey";
import { Expand, SpringIn } from "@/components/motion";
import { QuestionCard, QuestionForm, type Question } from "@/components/QuestionEditor";
import { StopTestControl } from "@/components/StopTestControl";
import { TestSettingsFields } from "@/components/TestSettingsFields";
import { useToast } from "@/components/Toast";
import { ErrorText } from "@/components/ui";

interface TestDetail {
  id: string;
  title: string;
  status: "DRAFT" | "PUBLISHED" | "CLOSED";
  durationMin: number;
  totalMarks: number;
  negativeMarking: number;
  startAt: string | null;
  endAt: string | null;
  holdResults: boolean;
  showAnswers: boolean;
  explanationUrl?: string | null;
  tabSwitchGuard: boolean;
  _count: { questions: number; assignments: number; attempts: number };
}

type StudioTab = "settings" | "questions" | "assign";

const TONE = { DRAFT: "gray", PUBLISHED: "green", CLOSED: "amber" } as const;

function toValues(test: TestDetail): TestSettingsValues {
  return {
    title: test.title,
    status: test.status,
    durationMin: String(test.durationMin),
    negativeMarking: String(test.negativeMarking ?? 0),
    startAt: toLocalInput(test.startAt),
    endAt: toLocalInput(test.endAt),
    holdResults: test.holdResults,
    showAnswers: test.showAnswers,
    explanationUrl: test.explanationUrl ?? "",
    tabSwitchGuard: test.tabSwitchGuard ?? true,
  };
}

function jumpTo(id: string | undefined) {
  if (!id) return;
  const el = document.getElementById(`q-${id}`);
  if (!el) return;
  el.scrollIntoView({ behavior: "smooth", block: "center" });
  el.classList.add("ring-2", "ring-amber-400", "ring-offset-2", "transition-shadow");
  window.setTimeout(() => el.classList.remove("ring-2", "ring-amber-400", "ring-offset-2"), 1500);
}

export default function TestDetailPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const toast = useToast();
  const [test, setTest] = useState<TestDetail | null>(() => peekApi<TestDetail>(`/api/admin/tests/${id}`)?.data ?? null);
  const [questions, setQuestions] = useState<Question[]>(() => peekApi<{ items: Question[] }>(`/api/admin/tests/${id}/questions`)?.data.items ?? []);
  const [loading, setLoading] = useState(() => !peekApi<TestDetail>(`/api/admin/tests/${id}`));
  const [error, setError] = useState("");
  const [adding, setAdding] = useState(false);

  const applyTest = useCallback(
    (t: Awaited<ReturnType<typeof api<TestDetail>>>, qs: Awaited<ReturnType<typeof api<{ items: Question[] }>>>) => {
      setLoading(false);
      if (!t.ok) return setError(t.status === 404 ? "This test no longer exists." : errorMessage(t));
      setError("");
      setTest(t.data);
      if (qs.ok) setQuestions(qs.data.items);
    },
    [],
  );

  const load = useCallback(async () => {
    const [t, qs] = await Promise.all([api<TestDetail>("GET", `/api/admin/tests/${id}`), api<{ items: Question[] }>("GET", `/api/admin/tests/${id}/questions`)]);
    applyTest(t, qs);
  }, [id, applyTest]);

  useEffect(() => {
    let active = true;
    Promise.all([api<TestDetail>("GET", `/api/admin/tests/${id}`), api<{ items: Question[] }>("GET", `/api/admin/tests/${id}/questions`)]).then(
      ([t, qs]) => {
        if (active) applyTest(t, qs);
      },
    );
    return () => {
      active = false;
    };
  }, [id, applyTest]);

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

  if (!test) {
    return (
      <div className="space-y-3">
        <ErrorText message={error || "Not found."} />
        <Link href="/admin/tests" className="text-sm text-brand-600 hover:underline">
          Back to tests
        </Link>
      </div>
    );
  }

  function removeTest() {
    const target = test!;
    toast.undo({
      text: `Deleted "${target.title}".`,
      pendingKey: `test:${target.id}`,
      onUndo: () => router.push(`/admin/tests/${target.id}`),
      onCommit: async () => {
        const res = await api("DELETE", `/api/admin/tests/${target.id}`);
        if (!res.ok) return { ok: false, error: errorMessage(res) };
      },
      beacon: { url: `/api/admin/tests/${target.id}`, method: "DELETE" },
    });
    router.push("/admin/tests");
  }

  function removeQuestion(q: Question, idx: number) {
    setQuestions((prev) => prev.filter((item) => item.id !== q.id));
    toast.undo({
      text: `Question ${idx + 1} deleted.`,
      pendingKey: `question:${q.id}`,
      onUndo: () =>
        setQuestions((prev) => {
          if (prev.some((item) => item.id === q.id)) return prev;
          const next = prev.slice();
          next.splice(Math.min(idx, next.length), 0, q);
          return next;
        }),
      onCommit: async () => {
        const res = await api("DELETE", `/api/admin/questions/${q.id}`);
        if (!res.ok) return { ok: false, error: errorMessage(res) };
        load();
      },
      beacon: { url: `/api/admin/questions/${q.id}`, method: "DELETE" },
    });
  }

  return (
    <TestStudio
      key={`${test.id}:${test.status}:${test.title}:${test.durationMin}:${test.negativeMarking}:${test.startAt ?? ""}:${test.endAt ?? ""}:${test.holdResults}:${test.showAnswers}:${test.explanationUrl ?? ""}:${test.tabSwitchGuard}:${test._count.assignments}`}
      test={test}
      questions={questions}
      adding={adding}
      setAdding={setAdding}
      onReload={load}
      onDeleteTest={removeTest}
      onDeleteQuestion={removeQuestion}
    />
  );
}

function TestStudio({
  test,
  questions,
  adding,
  setAdding,
  onReload,
  onDeleteTest,
  onDeleteQuestion,
}: {
  test: TestDetail;
  questions: Question[];
  adding: boolean;
  setAdding: (v: boolean) => void;
  onReload: () => Promise<void>;
  onDeleteTest: () => void;
  onDeleteQuestion: (q: Question, idx: number) => void;
}) {
  const toast = useToast();
  const initialValues = useMemo(() => toValues(test), [test]);
  const [f, setF] = useState<TestSettingsValues>(initialValues);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [actionError, setActionError] = useState("");
  const [tab, setTab] = useState<StudioTab>(questions.length === 0 ? "questions" : "settings");
  const [saving, setSaving] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [assigning, setAssigning] = useState(false);
  const [audience, setAudience] = useState<AudienceSelection>(() => ({
    mode: test._count.assignments > 0 ? "none" : "all",
    batches: [],
  }));

  const draft = test.status === "DRAFT";
  const missing = useMemo(
    () => questions.filter((q) => q.correctOption === null || q.correctOption >= q.options.length || q.options.some((o) => !o.trim())),
    [questions],
  );
  const totalMarks = test.totalMarks || questions.reduce((s, q) => s + q.marks, 0);
  const isDirty = useMemo(() => JSON.stringify(f) !== JSON.stringify(initialValues), [f, initialValues]);
  const readiness = getPublishReadiness({
    questionCount: questions.length,
    missingKeyCount: missing.length,
    assignedCount: test._count.assignments,
    willAutoAssign: audience.mode === "all" || (audience.mode === "batch" && audience.batches.length > 0),
  });

  async function persistSettings(overrideStatus?: TestDetail["status"]): Promise<boolean> {
    const v = validateTestSettings(f);
    setErrors(v);
    if (Object.keys(v).length > 0) {
      setTab("settings");
      return false;
    }
    const res = await api("PATCH", `/api/admin/tests/${test.id}`, {
      title: f.title.trim(),
      status: overrideStatus ?? f.status,
      durationMin: Number(f.durationMin),
      negativeMarking: Number(f.negativeMarking),
      startAt: fromLocalInput(f.startAt) ?? null,
      endAt: fromLocalInput(f.endAt) ?? null,
      holdResults: f.holdResults,
      showAnswers: f.showAnswers,
      explanationUrl: f.explanationUrl?.trim() || null,
      tabSwitchGuard: f.tabSwitchGuard,
    });
    if (!res.ok) {
      setActionError(errorMessage(res));
      return false;
    }
    return true;
  }

  async function persistAudience(): Promise<{ ok: boolean; assignedNow: number }> {
    if (audience.mode === "none") return { ok: true, assignedNow: 0 };
    if (audience.mode === "batch" && audience.batches.length === 0) {
      setActionError("Select at least one batch, or switch audience to Keep current / All students.");
      return { ok: false, assignedNow: 0 };
    }
    const res = await api<{ assigned: number; matched: number }>(
      "POST",
      `/api/admin/tests/${test.id}/assign`,
      audience.mode === "all" ? { all: true } : { batches: audience.batches },
    );
    if (!res.ok) {
      setActionError(errorMessage(res));
      return { ok: false, assignedNow: 0 };
    }
    return { ok: true, assignedNow: res.data.matched };
  }

  async function saveOnly(overrideStatus?: TestDetail["status"]) {
    setActionError("");
    setSaving(true);
    const okSettings = await persistSettings(overrideStatus);
    if (!okSettings) {
      setSaving(false);
      return;
    }
    const aud = await persistAudience();
    setSaving(false);
    if (!aud.ok) return;

    notifyLiveUpdate("tests", test.id);
    notifyLiveUpdate("results", test.id);
    toast(
      overrideStatus === "PUBLISHED"
        ? "Settings saved & test reopened live."
        : aud.assignedNow > 0
          ? "Settings & student assignments saved."
          : "Settings saved.",
    );
    await onReload();
  }

  async function saveAndPublishNow() {
    setActionError("");
    setPublishing(true);

    const okSettings = await persistSettings(draft ? "DRAFT" : undefined);
    if (!okSettings) {
      setPublishing(false);
      return;
    }
    const aud = await persistAudience();
    if (!aud.ok) {
      setPublishing(false);
      return;
    }

    if (!readiness.questionsReady) {
      setPublishing(false);
      await onReload();
      setTab("questions");
      if (missing.length > 0) {
        window.setTimeout(() => jumpTo(missing[0]?.id), 120);
      }
      const msg =
        questions.length === 0
          ? "Settings saved. Add at least one question before publishing."
          : `Settings saved. Set answer keys for ${missing.length} question${missing.length === 1 ? "" : "s"} before publishing.`;
      setActionError(msg);
      toast(msg, "error");
      return;
    }

    const res = await api<{ questionOrders?: number[] }>("POST", `/api/admin/tests/${test.id}/publish`);
    setPublishing(false);
    if (!res.ok) {
      const orders = res.data.questionOrders?.length
        ? ` Check question${res.data.questionOrders.length > 1 ? "s" : ""} ${res.data.questionOrders.join(", ")}.`
        : "";
      const msg = errorMessage(res) + orders;
      setActionError(msg);
      toast(msg, "error");
      await onReload();
      return;
    }

    notifyLiveUpdate("tests", test.id);
    notifyLiveUpdate("results", test.id);
    toast("Settings saved & test published! Students can see it immediately.");
    await onReload();
  }

  async function sendAudienceOnly() {
    setActionError("");
    setAssigning(true);
    if (audience.mode === "none") {
      setAssigning(false);
      return toast("Choose All students or Selected batches first.", "error");
    }
    if (audience.mode === "batch" && audience.batches.length === 0) {
      setAssigning(false);
      return toast("Select at least one batch.", "error");
    }
    const res = await api<{ assigned: number; matched: number }>(
      "POST",
      `/api/admin/tests/${test.id}/assign`,
      audience.mode === "all" ? { all: true } : { batches: audience.batches },
    );
    setAssigning(false);
    if (!res.ok) return toast(errorMessage(res), "error");
    notifyLiveUpdate("tests", test.id);
    toast(
      res.data.matched === 0 ? "No students matched." : `${res.data.assigned} newly assigned (${res.data.matched} matched).`,
      res.data.matched === 0 ? "error" : "success",
    );
    await onReload();
  }

  const tabs: { key: StudioTab; label: string; badge?: string; warn?: boolean }[] = [
    { key: "settings", label: "Publish & Settings", badge: isDirty ? "unsaved" : undefined },
    {
      key: "questions",
      label: `Questions (${questions.length})`,
      badge: missing.length > 0 ? `${missing.length} missing` : undefined,
      warn: missing.length > 0,
    },
    { key: "assign", label: `Assign (${test._count.assignments})` },
  ];

  return (
    <>
      <PageHeader
        back={{ href: "/admin/tests", label: "All tests" }}
        title={test.title}
        subtitle={`${questions.length} questions · ${test.durationMin} min · ${totalMarks} marks · ${test._count.assignments} assigned`}
        action={
          <>
            <Badge tone={TONE[test.status]} live={test.status === "PUBLISHED"}>
              {test.status.toLowerCase()}
            </Badge>
            {draft ? (
              <Button variant="primary" busy={publishing} onClick={() => void saveAndPublishNow()}>
                <Send className="h-4 w-4" /> Save &amp; Publish now
              </Button>
            ) : (
              <LinkButton
                href={`/admin/tests/${test.id}/results`}
                variant="primary"
                onMouseEnter={() => prefetchApi(`/api/admin/tests/${test.id}/results`)}
                onFocus={() => prefetchApi(`/api/admin/tests/${test.id}/results`)}
              >
                <BarChart3 className="h-4 w-4" /> View results ({test._count.attempts})
              </LinkButton>
            )}
            {test.status === "PUBLISHED" && (
              <StopTestControl small testId={test.id} testTitle={test.title} onStopped={onReload} />
            )}
            <Button small variant="ghost" onClick={onDeleteTest} className="text-red-600 hover:bg-red-50 hover:text-red-700">
              <Trash2 className="h-3.5 w-3.5" /> Delete
            </Button>
          </>
        }
      />

      {/* Studio navigation tabs */}
      <div className="mb-6 flex flex-wrap gap-2 border-b border-slate-200 pb-3" role="tablist" aria-label="Test studio sections">
        {tabs.map((item) => {
          const active = tab === item.key;
          return (
            <button
              key={item.key}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setTab(item.key)}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold transition sm:gap-2 sm:px-4 sm:text-sm ${
                active
                  ? "bg-slate-900 text-white shadow-sm"
                  : "bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50 hover:text-slate-900"
              }`}
            >
              {item.label}
              {item.badge && (
                <span
                  className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                    item.warn
                      ? active
                        ? "bg-amber-400 text-amber-950"
                        : "bg-amber-100 text-amber-800"
                      : active
                        ? "bg-white/20 text-white"
                        : "bg-brand-100 text-brand-700"
                  }`}
                >
                  {item.badge}
                </span>
              )}
            </button>
          );
        })}
      </div>

      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_340px]">
        {/* Left main workspace */}
        <div className="min-w-0 space-y-6">
          {tab === "settings" && (
            <>
              <Panel
                icon={Settings2}
                title="Test configuration & rules"
                description="Edit any field and use Save & Publish on the right to push changes live immediately."
              >
                <TestSettingsFields values={f} onChange={setF} errors={errors} showStatus={!draft} />
              </Panel>

              <Panel
                icon={UserPlus}
                title="Target students"
                description={`${test._count.assignments} student${test._count.assignments === 1 ? "" : "s"} currently assigned. Choose who receives this test when saving or publishing.`}
              >
                <BatchAudiencePicker
                  value={audience}
                  onChange={setAudience}
                  noneLabel="Keep existing"
                  hint={
                    test._count.assignments > 0
                      ? `${test._count.assignments} currently assigned student${test._count.assignments === 1 ? "" : "s"} will keep access.`
                      : "No students assigned yet—pick All students or Selected batches before publishing."
                  }
                />
              </Panel>

              {/* Inline quick-action bar for mobile / tablet viewports before scrolling to the Launchpad */}
              <div className="flex flex-col gap-2.5 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm xl:hidden">
                <ErrorText message={actionError} />
                {draft ? (
                  <div className="flex flex-col gap-2 sm:flex-row">
                    <Button variant="primary" className="w-full sm:flex-1" busy={publishing} onClick={() => void saveAndPublishNow()}>
                      <Send className="h-4 w-4" /> Save &amp; Publish immediately
                    </Button>
                    <Button className="w-full sm:w-auto" busy={saving} onClick={() => void saveOnly()}>
                      <Save className="h-4 w-4" /> Save draft
                    </Button>
                  </div>
                ) : test.status === "PUBLISHED" ? (
                  <Button variant="primary" className="w-full" busy={saving} onClick={() => void saveOnly()}>
                    <Save className="h-4 w-4" /> Save &amp; update live test
                  </Button>
                ) : (
                  <div className="flex flex-col gap-2 sm:flex-row">
                    <Button variant="primary" className="w-full sm:flex-1" busy={saving} onClick={() => void saveOnly("PUBLISHED")}>
                      <Send className="h-4 w-4" /> Save &amp; reopen test
                    </Button>
                    <Button className="w-full sm:w-auto" busy={saving} onClick={() => void saveOnly()}>
                      <Save className="h-4 w-4" /> Save settings
                    </Button>
                  </div>
                )}
              </div>
            </>
          )}

          {tab === "questions" && (
            <Panel
              icon={ListChecks}
              title="Questions & answer keys"
              description="Click the correct option on each question to set its answer key. Add, edit, or delete questions at any time."
            >
              {missing.length > 0 && (
                <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50/80 p-3.5 text-sm text-amber-900">
                  <span className="flex items-center gap-2 font-medium">
                    <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />
                    {missing.length} question{missing.length === 1 ? " needs" : "s need"} an answer key or non-empty options before publishing.
                  </span>
                  <Button small onClick={() => jumpTo(missing[0]?.id)}>
                    Jump to first missing
                  </Button>
                </div>
              )}

              {questions.length > 0 && <BulkAnswerKey testId={test.id} questions={questions} onDone={onReload} />}

              <div className="space-y-3">
                {questions.length === 0 && !adding && (
                  <Empty icon={ListChecks} title="No questions yet" text="Add a question below, or upload a document on the Documents page." />
                )}
                {questions.map((q, i) => (
                  <SpringIn key={q.id} delay={Math.min(i, 10) * 0.03} className="scroll-mt-28 rounded-xl">
                    <div id={`q-${q.id}`}>
                      <QuestionCard q={q} index={i} editable onChanged={onReload} onDelete={onDeleteQuestion} />
                    </div>
                  </SpringIn>
                ))}
                <Expand open={adding}>
                  {adding && (
                    <QuestionForm
                      testId={test.id}
                      title="New question"
                      onCancel={() => setAdding(false)}
                      onSaved={() => {
                        setAdding(false);
                        void onReload();
                      }}
                    />
                  )}
                </Expand>
              </div>
              {!adding && (
                <Button className="mt-4" onClick={() => setAdding(true)}>
                  <Plus className="h-4 w-4" /> Add question
                </Button>
              )}
            </Panel>
          )}

          {tab === "assign" && (
            <Panel
              icon={Users}
              title="Assign to students"
              description={`${test._count.assignments} student${test._count.assignments === 1 ? "" : "s"} currently assigned. Assigned students see the test immediately once published.`}
            >
              <div className="space-y-4">
                <BatchAudiencePicker value={audience} onChange={setAudience} />
                <Button variant="primary" busy={assigning} onClick={() => void sendAudienceOnly()}>
                  <UserPlus className="h-4 w-4" />
                  {audience.mode === "all"
                    ? "Assign to all students"
                    : `Assign to ${audience.batches.length || ""} batch${audience.batches.length === 1 ? "" : "es"}`.replace("  ", " ")}
                </Button>
              </div>
            </Panel>
          )}
        </div>

        {/* Right sticky Launch & Publish Rail */}
        <aside className="space-y-4 xl:sticky xl:top-6">
          <Panel
            icon={Rocket}
            title={draft ? "Publish launchpad" : test.status === "PUBLISHED" ? "Live test controls" : "Closed test"}
            className={
              draft && readiness.canPublish
                ? "border-emerald-200 bg-gradient-to-b from-emerald-50/40 to-white"
                : draft
                  ? "border-amber-200 bg-gradient-to-b from-amber-50/40 to-white"
                  : ""
            }
          >
            <div className="space-y-4">
              {/* Readiness checklist */}
              <ul className="space-y-2.5 text-sm">
                <li className="flex items-start justify-between gap-2 rounded-xl border border-slate-200/80 bg-white p-3">
                  <div className="flex items-start gap-2.5">
                    {readiness.questionsReady ? (
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                    ) : (
                      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
                    )}
                    <div>
                      <p className="font-medium text-slate-900">Questions &amp; keys</p>
                      <p className="text-xs text-slate-500">
                        {questions.length === 0
                          ? "Add at least 1 question."
                          : missing.length > 0
                            ? `${missing.length} missing answer key`
                            : `${questions.length} ready (${totalMarks} marks)`}
                      </p>
                    </div>
                  </div>
                  {!readiness.questionsReady && (
                    <button
                      type="button"
                      onClick={() => setTab("questions")}
                      className="shrink-0 text-xs font-semibold text-brand-600 hover:underline"
                    >
                      Fix
                    </button>
                  )}
                </li>

                <li className="flex items-start justify-between gap-2 rounded-xl border border-slate-200/80 bg-white p-3">
                  <div className="flex items-start gap-2.5">
                    {readiness.audienceReady ? (
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                    ) : (
                      <Users className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
                    )}
                    <div>
                      <p className="font-medium text-slate-900">Student audience</p>
                      <p className="text-xs text-slate-500">
                        {test._count.assignments > 0
                          ? `${test._count.assignments} assigned`
                          : audience.mode === "all"
                            ? "Will assign all students"
                            : audience.mode === "batch" && audience.batches.length > 0
                              ? `Will assign ${audience.batches.length} batch(es)`
                              : "0 assigned yet"}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setTab("assign")}
                    className="shrink-0 text-xs font-semibold text-brand-600 hover:underline"
                  >
                    Edit
                  </button>
                </li>

                <li className="rounded-xl border border-slate-200/80 bg-white p-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium text-slate-900">Active rules</span>
                    {isDirty && <Badge tone="blue">Unsaved</Badge>}
                  </div>
                  <div className="mt-2 flex flex-wrap gap-1.5 text-xs">
                    <span className="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-slate-700">{f.durationMin || test.durationMin}m</span>
                    <span
                      className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 font-medium ${
                        f.tabSwitchGuard ? "bg-brand-50 text-brand-700" : "bg-slate-100 text-slate-600"
                      }`}
                    >
                      {f.tabSwitchGuard ? <ShieldCheck className="h-3 w-3" /> : <ShieldOff className="h-3 w-3" />}
                      {f.tabSwitchGuard ? "Tab guard on" : "Tab guard off"}
                    </span>
                    <span className="rounded-md bg-slate-100 px-2 py-0.5 text-slate-700">
                      {f.holdResults ? "Hold results" : "Instant results"}
                    </span>
                    <span className="rounded-md bg-slate-100 px-2 py-0.5 text-slate-700">
                      {f.showAnswers ? "Mistakes shown" : "Score only"}
                    </span>
                  </div>
                </li>
              </ul>

              <ErrorText message={actionError} />

              {/* Action buttons */}
              <div className="space-y-2.5 pt-1">
                {draft ? (
                  <>
                    <Button variant="primary" className="w-full" busy={publishing} onClick={() => void saveAndPublishNow()}>
                      <Send className="h-4 w-4" /> Save &amp; Publish immediately
                    </Button>
                    <Button className="w-full" busy={saving} onClick={() => void saveOnly()}>
                      <Save className="h-4 w-4" /> Save draft settings
                    </Button>
                  </>
                ) : test.status === "PUBLISHED" ? (
                  <>
                    <Button variant="primary" className="w-full" busy={saving} onClick={() => void saveOnly()}>
                      <Save className="h-4 w-4" /> Save &amp; update live test
                    </Button>
                    <div className="grid grid-cols-2 gap-2">
                      <LinkButton href={`/admin/tests/${test.id}/results`} className="w-full">
                        <BarChart3 className="h-4 w-4" /> Results
                      </LinkButton>
                      <div className="[&>button]:w-full">
                        <StopTestControl testId={test.id} testTitle={test.title} onStopped={onReload} />
                      </div>
                    </div>
                  </>
                ) : (
                  <>
                    <Button variant="primary" className="w-full" busy={saving} onClick={() => void saveOnly("PUBLISHED")}>
                      <Send className="h-4 w-4" /> Save &amp; reopen test
                    </Button>
                    <Button className="w-full" busy={saving} onClick={() => void saveOnly()}>
                      <Save className="h-4 w-4" /> Save settings
                    </Button>
                  </>
                )}
              </div>
            </div>
          </Panel>
        </aside>
      </div>
    </>
  );
}
