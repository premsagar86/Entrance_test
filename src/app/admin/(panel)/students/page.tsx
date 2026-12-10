"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { Download, GraduationCap, Pencil, Plus, Search, Trash2, Upload, X } from "lucide-react";
import { api, errorMessage, peekApi, postText } from "@/lib/client-api";
import { Avatar, Badge, Button, Empty, FieldError, PageHeader, Panel, SkeletonRows, formatDate } from "@/components/admin";
import { Expand, SpringIn } from "@/components/motion";
import { Modal } from "@/components/Modal";
import { useToast } from "@/components/Toast";
import { ErrorText, Field, InfoText } from "@/components/ui";

interface Student {
  id: string;
  email: string;
  name: string;
  rollNo: string | null;
  batch: string | null;
  hasDob?: boolean;
  createdAt: string;
}
interface ImportResult {
  created: number;
  skippedExisting: number;
  rejected?: number;
  errors: { row: number; error: string }[];
}

const PAGE_SIZE = 50;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function validate(
  f: { email: string; name: string; dob: string; rollNo: string; clearDob?: boolean },
  requireDob: boolean,
  hasExistingDob: boolean,
) {
  const e: Record<string, string> = {};
  if (!EMAIL_RE.test(f.email.trim())) e.email = "Enter a valid email address.";
  if (!f.name.trim()) e.name = "Name is required.";
  if (requireDob && !f.dob) e.dob = "Date of birth is required.";
  else if (f.dob && new Date(f.dob) > new Date()) e.dob = "Date of birth cannot be in the future.";
  if (f.rollNo.length > 40) e.rollNo = "Roll number is too long.";
  if (!requireDob && !f.rollNo.trim() && (f.clearDob || (!hasExistingDob && !f.dob))) {
    e.rollNo = "Roll number is required when no date of birth is set.";
  }
  return e;
}

export default function StudentsPage() {
  const [items, setItems] = useState<Student[]>(() => peekApi<{ items: Student[]; total: number }>("/api/admin/students?page=1&q=")?.data.items ?? []);
  const [total, setTotal] = useState(() => peekApi<{ items: Student[]; total: number }>("/api/admin/students?page=1&q=")?.data.total ?? 0);
  const [batches, setBatches] = useState<string[]>(() => peekApi<{ items: { name: string }[] }>("/api/admin/batches")?.data.items.map((b) => b.name) ?? []);
  const [page, setPage] = useState(1);
  const [q, setQ] = useState("");
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(() => !peekApi("/api/admin/students?page=1&q="));
  const [error, setError] = useState("");
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<Student | null>(null);
  const toast = useToast();

  const applyStudents = useCallback((res: Awaited<ReturnType<typeof api<{ items: Student[]; total: number }>>>) => {
    setLoading(false);
    if (!res.ok) return setError(errorMessage(res));
    setError("");
    setItems(res.data.items);
    setTotal(res.data.total);
  }, []);

  const loadBatches = useCallback(async () => {
    const res = await api<{ items: { name: string }[] }>("GET", "/api/admin/batches");
    if (res.ok) setBatches(res.data.items.map((b) => b.name));
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    applyStudents(await api<{ items: Student[]; total: number }>("GET", `/api/admin/students?page=${page}&q=${encodeURIComponent(query)}`));
    void loadBatches();
  }, [page, query, applyStudents, loadBatches]);

  useEffect(() => {
    let active = true;
    api<{ items: Student[]; total: number }>("GET", `/api/admin/students?page=${page}&q=${encodeURIComponent(query)}`).then((res) => {
      if (active) applyStudents(res);
    });
    return () => {
      active = false;
    };
  }, [page, query, applyStudents]);

  useEffect(() => {
    let active = true;
    api<{ items: { name: string }[] }>("GET", "/api/admin/batches").then((res) => {
      if (active && res.ok) setBatches(res.data.items.map((b) => b.name));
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
    }, 300);
    return () => clearTimeout(t);
  }, [q]);

  function remove(student: Student) {
    const idx = items.findIndex((x) => x.id === student.id);
    setItems((prev) => prev.filter((x) => x.id !== student.id));
    setTotal((t) => Math.max(0, t - 1));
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

  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <>
      <PageHeader
        title="Students"
        icon={GraduationCap}
        subtitle={`${total} registered. Only registered students can sign in.`}
        action={
          <Button variant="primary" onClick={() => setAdding((v) => !v)}>
            <Plus className={`h-4 w-4 transition-transform duration-300 ${adding ? "rotate-45" : ""}`} /> {adding ? "Close form" : "Add student"}
          </Button>
        }
      />

      <Expand open={adding}>
        <div className="pb-6">
          {adding && (
            <Panel icon={Plus} title="Add a student">
              <StudentForm
                batches={batches}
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
      <ImportPanel onDone={load} />

      <Panel className="mt-6" index={2}>
        <div className="relative mb-4 max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input className="input-base pl-10 pr-9" placeholder="Search name, email or roll no" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search students" />
          {q && (
            <button onClick={() => setQ("")} aria-label="Clear search" className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-full p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600">
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
        {error && (
          <div className="mb-4">
            <ErrorText message={error} />
          </div>
        )}
        {loading && items.length === 0 ? (
          <SkeletonRows rows={6} />
        ) : items.length === 0 ? (
          <Empty icon={GraduationCap} title={query ? "No students match your search" : "No students yet"} text={query ? undefined : "Add a student or import a CSV to get started."} />
        ) : (
          <>
            <div className={`space-y-3 transition-opacity md:hidden ${loading ? "opacity-60" : ""}`}>
              {items.map((s) => (
                <div key={s.id} className="rounded-xl border border-slate-200 bg-slate-50/40 p-3.5">
                  <div className="flex items-start gap-3">
                    <Avatar name={s.name} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-medium text-slate-900">{s.name}</p>
                      <p className="truncate text-xs text-slate-500">{s.email}</p>
                      <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                        {s.rollNo && <span className="font-mono">Roll {s.rollNo}</span>}
                        {s.batch && <Badge tone="blue">{s.batch}</Badge>}
                        <span>{formatDate(s.createdAt)}</span>
                      </div>
                    </div>
                  </div>
                  <div className="mt-3 flex items-center justify-end gap-2 border-t border-slate-200/70 pt-2.5">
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

            <div className={`hidden overflow-x-auto transition-opacity md:block ${loading ? "opacity-60" : ""}`}>
              <table className="tbl min-w-[680px]">
              <thead>
                <tr>
                  <th>Student</th>
                  <th>Roll no</th>
                  <th>Batch</th>
                  <th>Added</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {items.map((s) => (
                  <tr key={s.id} className="group">
                    <td>
                      <div className="flex items-center gap-3">
                        <Avatar name={s.name} />
                        <div className="min-w-0">
                          <p className="truncate font-medium text-slate-900">{s.name}</p>
                          <p className="truncate text-xs text-slate-500">{s.email}</p>
                        </div>
                      </div>
                    </td>
                    <td className="font-mono text-xs text-slate-600">{s.rollNo ?? <span className="text-slate-300">-</span>}</td>
                    <td>{s.batch ? <Badge tone="blue">{s.batch}</Badge> : <span className="text-slate-300">-</span>}</td>
                    <td className="text-slate-500">{formatDate(s.createdAt)}</td>
                    <td className="text-right opacity-80 transition-opacity group-hover:opacity-100">
                      <div className="inline-flex items-center gap-2">
                        <Button small variant="ghost" onClick={() => setEditing(s)}>
                          <Pencil className="h-3.5 w-3.5" /> Edit
                        </Button>
                        <Button small variant="ghost" onClick={() => remove(s)} className="text-red-600 hover:bg-red-50 hover:text-red-700">
                          <Trash2 className="h-3.5 w-3.5" /> Delete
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
        {pages > 1 && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-sm text-slate-500">
            <span>
              Page {page} of {pages}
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
                  <p className="text-xs text-slate-500">{editing.email}</p>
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
              onDone={(updated) => {
                if (updated) {
                  setItems((prev) => prev.map((x) => (x.id === updated.id ? updated : x)));
                }
                setEditing(null);
                void load();
              }}
              onCancel={() => setEditing(null)}
            />
          </div>
        )}
      </Modal>
    </>
  );
}

function StudentForm({
  initial,
  batches,
  onDone,
  onCancel,
}: {
  initial?: Student;
  batches: string[];
  onDone: (updated?: Student) => void;
  onCancel: () => void;
}) {
  const toast = useToast();
  const batchListId = useId();
  const isEdit = Boolean(initial);
  const hasExistingDob = initial?.hasDob ?? true;
  const [f, setF] = useState({
    email: initial?.email ?? "",
    name: initial?.name ?? "",
    rollNo: initial?.rollNo ?? "",
    dob: "",
    clearDob: false,
    batch: initial?.batch ?? "",
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [serverError, setServerError] = useState("");
  const [busy, setBusy] = useState(false);
  const set = (k: "email" | "name" | "rollNo" | "dob" | "batch") => (e: React.ChangeEvent<HTMLInputElement>) =>
    setF({ ...f, [k]: e.target.value, ...(k === "dob" && e.target.value ? { clearDob: false } : {}) });

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const v = validate(f, !isEdit, hasExistingDob);
    setErrors(v);
    if (Object.keys(v).length) return;
    setBusy(true);
    setServerError("");
    const payload = {
      email: f.email.trim(),
      name: f.name.trim(),
      ...(isEdit
        ? {
            rollNo: f.rollNo.trim() || null,
            batch: f.batch.trim() || null,
            ...(f.clearDob ? { dob: null } : f.dob ? { dob: f.dob } : {}),
          }
        : {
            ...(f.rollNo.trim() ? { rollNo: f.rollNo.trim() } : {}),
            ...(f.batch.trim() ? { batch: f.batch.trim() } : {}),
            dob: f.dob,
          }),
    };
    const res = isEdit
      ? await api<{ ok: true; student?: Student }>("PATCH", `/api/admin/students/${initial!.id}`, payload)
      : await api<{ id: string }>("POST", "/api/admin/students", payload);
    setBusy(false);
    if (!res.ok) return setServerError(errorMessage(res));
    toast(isEdit ? `${f.name.trim()} updated.` : `${f.name.trim()} was added.`);
    onDone(isEdit && "student" in res.data ? res.data.student : undefined);
  }

  return (
    <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2" noValidate>
      <div>
        <Field label="Full name" data-autofocus={isEdit || undefined} value={f.name} onChange={set("name")} maxLength={120} />
        <FieldError message={errors.name} />
      </div>
      <div>
        <Field label="Email" type="email" value={f.email} onChange={set("email")} maxLength={254} />
        <FieldError message={errors.email} />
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
                : "No DOB set yet (roll number login only)."
              : undefined
          }
        />
        <FieldError message={errors.dob} />
        {isEdit && hasExistingDob && (
          <label className="mt-2 flex cursor-pointer items-center gap-2 text-xs text-slate-600">
            <input
              type="checkbox"
              checked={f.clearDob}
              disabled={!f.rollNo.trim() || Boolean(f.dob)}
              onChange={(e) => setF({ ...f, clearDob: e.target.checked })}
              className="h-3.5 w-3.5 rounded border-slate-300 text-brand-600 focus:ring-brand-500 disabled:opacity-50"
            />
            <span>Clear DOB {!f.rollNo.trim() ? "(requires roll number)" : ""}</span>
          </label>
        )}
      </div>
      <div>
        <Field label={isEdit ? "Roll number" : "Roll number (optional)"} value={f.rollNo} onChange={set("rollNo")} maxLength={40} />
        <FieldError message={errors.rollNo} />
      </div>
      <div className="sm:col-span-2">
        <Field
          label="Batch (optional)"
          list={batchListId}
          value={f.batch}
          onChange={set("batch")}
          maxLength={60}
          hint="Used to assign tests to a group."
        />
        <datalist id={batchListId}>
          {batches.map((b) => (
            <option key={b} value={b} />
          ))}
        </datalist>
      </div>
      <div className="space-y-3 sm:col-span-2">
        <ErrorText message={serverError} />
        <div className="flex gap-2">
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

const TEMPLATE = "email,name,dob,rollNo,batch\nasha@example.com,Asha Verma,2006-04-18,2024-001,Batch A\n";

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
    <Panel index={1} icon={Upload} title="Import from CSV" description="Columns: email, name, dob (YYYY-MM-DD or DD-MM-YYYY), rollNo/roll_number, batch. DOB can be blank if rollNo is provided. Up to 2000 rows.">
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
        {result && (() => {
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
