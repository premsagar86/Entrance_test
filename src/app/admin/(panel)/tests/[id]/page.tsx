"use client";

import { useCallback, useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { BarChart3, CheckCircle2, ListChecks, Plus, Send, Settings2, Trash2, UserPlus, X } from "lucide-react";
import { api, errorMessage, peekApi, prefetchApi } from "@/lib/client-api";
import { notifyLiveUpdate } from "@/lib/live-updates";
import { Badge, Button, Empty, FieldError, LinkButton, PageHeader, Panel, Select, Skeleton, SkeletonRows, Toggle, fromLocalInput, toLocalInput } from "@/components/admin";
import { Expand, SpringIn } from "@/components/motion";
import { useToast } from "@/components/Toast";
import { ErrorText, Field, Segmented } from "@/components/ui";
import { QuestionCard, QuestionForm, type Question } from "@/components/QuestionEditor";
import { BulkAnswerKey } from "@/components/BulkAnswerKey";
import { StopTestControl } from "@/components/StopTestControl";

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
  tabSwitchGuard: boolean;
  _count: { questions: number; assignments: number; attempts: number };
}

const TONE = { DRAFT: "gray", PUBLISHED: "green", CLOSED: "amber" } as const;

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
          <SkeletonRows rows={4} />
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

  const draft = test.status === "DRAFT";
  const missing = questions.filter((q) => q.correctOption === null || q.correctOption >= q.options.length || q.options.some((o) => !o.trim()));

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
    <>
      <PageHeader
        back={{ href: "/admin/tests", label: "All tests" }}
        title={test.title}
        subtitle={`${test._count.questions} questions, ${test.durationMin} min, ${test.totalMarks || questions.reduce((s, q) => s + q.marks, 0)} marks`}
        action={
          <>
            <Badge tone={TONE[test.status]} live={test.status === "PUBLISHED"}>
              {test.status.toLowerCase()}
            </Badge>
            {!draft && (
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
              <StopTestControl small testId={test.id} testTitle={test.title} onStopped={load} />
            )}
            <Button small variant="ghost" onClick={removeTest} className="text-red-600 hover:bg-red-50 hover:text-red-700">
              <Trash2 className="h-3.5 w-3.5" /> Delete test
            </Button>
          </>
        }
      />
           
      <div className="space-y-6">
        {draft && <PublishPanel testId={test.id} count={questions.length} missing={missing.length} onDone={load} onJump={() => jumpTo(missing[0]?.id)} />}
        <SettingsPanel key={`${test.id}:${test.status}`} test={test} onSaved={load} />
        <AssignPanel testId={test.id} assigned={test._count.assignments} onDone={load} />
        <Panel
          index={2}
          icon={ListChecks}
          title="Questions"
          description="Click the correct option on each question to set its answer key. Add, edit, or delete questions at any time."
        >
          {questions.length > 0 && <BulkAnswerKey testId={test.id} questions={questions} onDone={load} />}
          <div className="space-y-3">
            {questions.length === 0 && !adding && <Empty icon={ListChecks} title="No questions yet" text="Add one below, or upload a document on the Documents page." />}
            {questions.map((q, i) => (
              <SpringIn key={q.id} delay={Math.min(i, 10) * 0.03} className="scroll-mt-28 rounded-xl">
                <div id={`q-${q.id}`}>
                  <QuestionCard q={q} index={i} editable onChanged={load} onDelete={removeQuestion} />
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
                    load();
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

        
      </div>
    </>
  );
}

function PublishPanel({ testId, count, missing, onDone, onJump }: { testId: string; count: number; missing: number; onDone: () => void; onJump: () => void }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const ready = count > 0 && missing === 0;

  async function publish() {
    setBusy(true);
    setError("");
    const res = await api<{ questionOrders?: number[] }>("POST", `/api/admin/tests/${testId}/publish`);
    setBusy(false);
    if (!res.ok) {
      const orders = res.data.questionOrders?.length ? ` Check question${res.data.questionOrders.length > 1 ? "s" : ""} ${res.data.questionOrders.join(", ")}.` : "";
      return setError(errorMessage(res) + orders);
    }
    toast("Test published. Assigned students can now see it.");
    notifyLiveUpdate("tests", testId);
    onDone();
  }

  return (
    <Panel className={ready ? "border-emerald-200 bg-gradient-to-r from-emerald-50/70 to-white" : "border-amber-200 bg-gradient-to-r from-amber-50/70 to-white"}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className={`flex h-10 w-10 items-center justify-center rounded-xl ${ready ? "bg-emerald-100 text-emerald-600" : "bg-amber-100 text-amber-600"}`}>
            <CheckCircle2 className="h-5 w-5" />
          </span>
          <div>
            <p className="font-semibold text-slate-900">{ready ? "Ready to publish" : "Not ready to publish"}</p>
            <p className="text-sm text-slate-500">
              {count === 0 ? "Add at least one question." : missing > 0 ? `${missing} question${missing > 1 ? "s" : ""} need an answer key or have empty options.` : "Every question has an answer key. Publishing locks the questions and timing."}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {missing > 0 && (
            <Button onClick={onJump}>Jump to first missing key</Button>
          )}
          <Button variant="primary" disabled={!ready} busy={busy} onClick={publish}>
            <Send className="h-4 w-4" /> Publish test
          </Button>
        </div>
      </div>
      <div className="mt-3">
        <ErrorText message={error} />
      </div>
    </Panel>
  );
}

function SettingsPanel({ test, onSaved }: { test: TestDetail; onSaved: () => void }) {
  const toast = useToast();
  const [f, setF] = useState({
    title: test.title,
    status: test.status,
    durationMin: String(test.durationMin),
    negativeMarking: String(test.negativeMarking ?? 0),
    startAt: toLocalInput(test.startAt),
    endAt: toLocalInput(test.endAt),
    holdResults: test.holdResults,
    showAnswers: test.showAnswers,
    tabSwitchGuard: test.tabSwitchGuard ?? true,
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const v: Record<string, string> = {};
    const dur = Number(f.durationMin);
    const neg = Number(f.negativeMarking);
    if (!f.title.trim()) v.title = "Title is required.";
    if (!Number.isInteger(dur) || dur < 1 || dur > 600) v.durationMin = "Enter minutes between 1 and 600.";
    if (!Number.isFinite(neg) || neg < 0 || neg > 1) v.negativeMarking = "Enter a fraction between 0 and 1.";
    if (f.startAt && f.endAt && new Date(f.endAt) <= new Date(f.startAt)) v.endAt = "End must be after the start.";
    setErrors(v);
    if (Object.keys(v).length) return;
    setBusy(true);
    const res = await api("PATCH", `/api/admin/tests/${test.id}`, {
      title: f.title.trim(),
      status: f.status,
      durationMin: dur,
      negativeMarking: neg,
      startAt: fromLocalInput(f.startAt) ?? null,
      endAt: fromLocalInput(f.endAt) ?? null,
      holdResults: f.holdResults,
      showAnswers: f.showAnswers,
      tabSwitchGuard: f.tabSwitchGuard,
    });
    setBusy(false);
    if (res.ok) {
      toast("Settings saved.");
      notifyLiveUpdate("tests", test.id);
      notifyLiveUpdate("results", test.id);
      onSaved();
    } else {
      toast(errorMessage(res), "error");
    }
  }

  return (
    <Panel index={1} icon={Settings2} title="Settings" description="Update schedule, duration, scoring, status, and result visibility at any time.">
      <form onSubmit={save} noValidate className="grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <Field label="Title" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} maxLength={200} />
          <FieldError message={errors.title} />
        </div>
        <div>
          <Field label="Duration (minutes)" type="number" min={1} max={600} value={f.durationMin} onChange={(e) => setF({ ...f, durationMin: e.target.value })} />
          <FieldError message={errors.durationMin} />
        </div>
        <div>
          <Select label="Status" value={f.status} onChange={(e) => setF({ ...f, status: e.target.value as TestDetail["status"] })}>
            <option value="DRAFT">Draft</option>
            <option value="PUBLISHED">Published</option>
            <option value="CLOSED">Closed</option>
          </Select>
        </div>
        <div>
          <Field label="Opens" type="datetime-local" value={f.startAt} onChange={(e) => setF({ ...f, startAt: e.target.value })} />
        </div>
        <div>
          <Field label="Closes" type="datetime-local" value={f.endAt} onChange={(e) => setF({ ...f, endAt: e.target.value })} />
          <FieldError message={errors.endAt} />
        </div>
        <div>
          <Field label="Negative marking (0 to 1)" type="number" step="0.05" min={0} max={1} value={f.negativeMarking} onChange={(e) => setF({ ...f, negativeMarking: e.target.value })} />
          <FieldError message={errors.negativeMarking} />
        </div>
        <div />
        <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-4">
          <Toggle label="Show right/wrong answers & mistakes" description="Students see what they picked, what was wrong, and the correct answer once results are visible." checked={f.showAnswers} onChange={(v) => setF({ ...f, showAnswers: v })} />
        </div>
        <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-4">
          <Toggle label="Hold results until I release them" description="Off means instant results." checked={f.holdResults} onChange={(v) => setF({ ...f, holdResults: v })} />
        </div>
        <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-4 sm:col-span-2">
          <Toggle
            label="Tab-switch & fullscreen guard"
            description="When on, students must stay in a single tab (and desktop fullscreen); 3 warnings then auto-submit. Turn off to allow taking the test freely."
            checked={f.tabSwitchGuard}
            onChange={(v) => setF({ ...f, tabSwitchGuard: v })}
          />
        </div>
        <div className="sm:col-span-2">
          <Button type="submit" variant="primary" busy={busy}>
            Save settings
          </Button>
        </div>
      </form>
    </Panel>
  );
}

function AssignPanel({ testId, assigned, onDone }: { testId: string; assigned: number; onDone: () => void }) {
  const toast = useToast();
  const [mode, setMode] = useState<"all" | "batch">("all");
  const [batches, setBatches] = useState<{ name: string; count: number }[]>([]);
  const [total, setTotal] = useState(0);
  const [picked, setPicked] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api<{ items: { name: string; count: number }[]; total: number }>("GET", "/api/admin/batches").then((res) => {
      if (res.ok) {
        setBatches(res.data.items);
        setTotal(res.data.total);
      }
    });
  }, []);

  const remaining = batches.filter((b) => !picked.includes(b.name));
  const pickedCount = batches.filter((b) => picked.includes(b.name)).reduce((s, b) => s + b.count, 0);

  async function assign() {
    if (mode === "batch" && picked.length === 0) return toast("Select at least one batch.", "error");
    setBusy(true);
    const res = await api<{ assigned: number; matched: number }>("POST", `/api/admin/tests/${testId}/assign`, mode === "all" ? { all: true } : { batches: picked });
    setBusy(false);
    if (!res.ok) return toast(errorMessage(res), "error");
    notifyLiveUpdate("tests", testId);
    toast(res.data.matched === 0 ? "No students matched." : `${res.data.assigned} newly assigned (${res.data.matched} matched).`, res.data.matched === 0 ? "error" : "success");
    onDone();
  }

  return (
    <Panel index={3} icon={UserPlus} title="Assign to students" description={`${assigned} student${assigned === 1 ? "" : "s"} currently assigned. Students only see published tests assigned to them.`}>
      <div className="space-y-4">
        <div className="max-w-sm">
          <Segmented value={mode} onChange={setMode} options={[{ value: "all", label: "All students" }, { value: "batch", label: "Selected batches" }]} />
        </div>

        {mode === "all" ? (
          <SpringIn y={8} className="text-sm text-slate-600">
            The test will be sent to <strong>every student</strong>{total ? ` (${total})` : ""}.
          </SpringIn>
        ) : (
          <SpringIn y={8} className="space-y-3">
            <div className="max-w-sm">
              <Select
                aria-label="Add a batch"
                value=""
                disabled={remaining.length === 0}
                onChange={(e) => e.target.value && setPicked([...picked, e.target.value])}
              >
                <option value="">{batches.length === 0 ? "No batches yet" : remaining.length === 0 ? "All batches selected" : "Select a batch to add..."}</option>
                {remaining.map((b) => (
                  <option key={b.name} value={b.name}>
                    {b.name} ({b.count} student{b.count === 1 ? "" : "s"})
                  </option>
                ))}
              </Select>
            </div>
            {picked.length > 0 && (
              <div className="flex flex-wrap items-center gap-2">
                {picked.map((name) => (
                  <span key={name} className="inline-flex items-center gap-1.5 rounded-full bg-brand-50 py-1 pl-3 pr-1.5 text-sm font-medium text-brand-700">
                    {name}
                    <button type="button" aria-label={`Remove ${name}`} onClick={() => setPicked(picked.filter((x) => x !== name))} className="flex h-5 w-5 items-center justify-center rounded-full hover:bg-brand-100">
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </span>
                ))}
                <span className="font-mono text-xs text-slate-500">{pickedCount} students</span>
              </div>
            )}
          </SpringIn>
        )}

        <Button variant="primary" busy={busy} onClick={assign}>
          {mode === "all" ? "Send to all students" : `Send to ${picked.length || ""} batch${picked.length === 1 ? "" : "es"}`.replace("  ", " ")}
        </Button>
      </div>
    </Panel>
  );
}
