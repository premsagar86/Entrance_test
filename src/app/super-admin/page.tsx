"use client";

import { Fragment, useCallback, useEffect, useState } from "react";
import {
  Activity,
  BookOpen,
  Building2,
  Check,
  ChevronRight,
  Copy,
  PauseCircle,
  Pencil,
  PlayCircle,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Trash2,
  Users,
  X,
} from "lucide-react";
import { api, errorMessage, peekApi } from "@/lib/client-api";
import {
  Avatar,
  Badge,
  Button,
  Empty,
  FieldError,
  PageHeader,
  Panel,
  Select,
  SkeletonCards,
  SkeletonRows,
  Spinner,
  formatDate,
} from "@/components/admin";
import { CountUp, Expand, SpringIn } from "@/components/motion";
import { Modal } from "@/components/Modal";
import { useToast } from "@/components/Toast";
import { ErrorText, Field } from "@/components/ui";

interface AdminRow {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  college: string;
  inviteCode: string;
  isActive: boolean;
  createdAt: string;
  studentCount: number;
  testCount: number;
  publishedTestCount: number;
  attemptCount: number;
  inProgressCount: number;
}

interface DashboardData {
  stats: {
    totalAdmins: number;
    activeAdmins: number;
    suspendedAdmins: number;
    totalStudents: number;
    totalTests: number;
    publishedTests: number;
    totalAttempts: number;
    inProgressAttempts: number;
  };
  admins: AdminRow[];
}

interface AdminTestItem {
  id: string;
  title: string;
  status: "DRAFT" | "PUBLISHED" | "CLOSED";
  durationMin: number;
  totalMarks: number;
  assignAll: boolean;
  assignBatches: string[];
  questionCount: number;
  assignedCount: number;
  attemptsTaken: number;
  attemptsLive: number;
  createdAt: string;
}

type StatusFilter = "all" | "active" | "suspended";
type SortKey = "attempts" | "students" | "tests" | "recent";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function SuperAdminDashboardPage() {
  const toast = useToast();
  const [q, setQ] = useState("");
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<StatusFilter>("all");
  const [sort, setSort] = useState<SortKey>("attempts");

  const cacheKey = `/api/super-admin/dashboard?q=&status=all&sort=attempts`;
  const initial = peekApi<DashboardData>(cacheKey)?.data ?? null;
  const [data, setData] = useState<DashboardData | null>(initial);
  const [loading, setLoading] = useState(() => !initial);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");

  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [modalAdmin, setModalAdmin] = useState<AdminRow | "new" | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const path = `/api/super-admin/dashboard?q=${encodeURIComponent(query)}&status=${status}&sort=${sort}`;

  const load = useCallback(
    async (manual = false) => {
      if (manual) setRefreshing(true);
      const res = await api<DashboardData>("GET", path);
      setLoading(false);
      setRefreshing(false);
      if (!res.ok) return setError(errorMessage(res));
      setError("");
      setData(res.data);
    },
    [path],
  );

  useEffect(() => {
    let active = true;
    api<DashboardData>("GET", path).then((res) => {
      if (!active) return;
      setLoading(false);
      if (!res.ok) return setError(errorMessage(res));
      setError("");
      setData(res.data);
    });
    return () => {
      active = false;
    };
  }, [path]);

  useEffect(() => {
    const t = setTimeout(() => setQuery(q.trim()), 280);
    return () => clearTimeout(t);
  }, [q]);

  async function toggleActive(row: AdminRow) {
    const next = !row.isActive;
    const res = await api("PATCH", `/api/super-admin/admins/${row.id}`, { isActive: next });
    if (!res.ok) {
      toast(errorMessage(res), "error");
      return;
    }
    toast(next ? `${row.college} (${row.name}) activated.` : `${row.college} (${row.name}) suspended.`);
    void load();
  }

  async function deleteAdmin(row: AdminRow) {
    const ok = window.confirm(
      `Permanently delete ${row.name} (${row.college})?\n\nThis also deletes all of their students, tests, results and documents. This cannot be undone.`,
    );
    if (!ok) return;
    const res = await api("DELETE", `/api/super-admin/admins/${row.id}`);
    if (!res.ok) {
      toast(errorMessage(res), "error");
      return;
    }
    toast(`${row.college} (${row.name}) deleted.`);
    setExpandedId((prev) => (prev === row.id ? null : prev));
    void load();
  }

  function copyJoinLink(row: AdminRow) {
    const url = `${window.location.origin}/signup?code=${encodeURIComponent(row.inviteCode)}`;
    navigator.clipboard?.writeText(url).catch(() => {});
    setCopiedId(row.id);
    toast(`Copied student signup link for ${row.college}.`);
    window.setTimeout(() => setCopiedId((prev) => (prev === row.id ? null : prev)), 2000);
  }

  const stats = data?.stats;
  const admins = data?.admins ?? [];

  return (
    <>
      <PageHeader
        icon={ShieldCheck}
        title="Super Admin Dashboard"
        subtitle="Monitor every college admin, student count, created tests, and total tests taken across the platform."
        action={
          <>
            <Button onClick={() => void load(true)} busy={refreshing}>
              <RefreshCw className="h-4 w-4" /> Refresh
            </Button>
            <Button variant="primary" onClick={() => setModalAdmin("new")}>
              <Plus className="h-4 w-4" /> Add college admin
            </Button>
          </>
        }
      />

      {loading && !data ? (
        <div className="space-y-6">
          <SkeletonCards count={4} />
          <Panel>
            <SkeletonRows rows={5} />
          </Panel>
        </div>
      ) : (
        <>
          {/* Platform-wide KPIs */}
          {stats && (
            <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
              <KpiCard
                icon={Building2}
                label="Colleges / Admins"
                value={stats.totalAdmins}
                note={`${stats.activeAdmins} active · ${stats.suspendedAdmins} suspended`}
                tone="bg-brand-50 text-brand-600"
              />
              <KpiCard
                icon={Users}
                label="Total students"
                value={stats.totalStudents}
                note="Across all colleges"
                tone="bg-orange-50 text-orange-600"
              />
              <KpiCard
                icon={BookOpen}
                label="Tests created"
                value={stats.totalTests}
                note={`${stats.publishedTests} currently published`}
                tone="bg-emerald-50 text-emerald-600"
              />
              <KpiCard
                icon={Activity}
                label="Total tests taken"
                value={stats.totalAttempts}
                note={`${stats.inProgressAttempts} taking right now`}
                tone="bg-amber-50 text-amber-600"
              />
            </div>
          )}

          <ErrorText message={error} />

          <Panel icon={Building2} title="Admins & Colleges" description="Click any college admin to view their created tests and attempt counts.">
            {/* Search & Filters */}
            <div className="mb-4 grid gap-3 md:grid-cols-[minmax(0,1fr)_180px_200px]">
              <div className="relative min-w-0">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  className="input-base h-10 pl-10 pr-9"
                  placeholder="Search college, admin name, email, phone, or code"
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  aria-label="Search admins or colleges"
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

              <Select aria-label="Filter by status" value={status} onChange={(e) => setStatus(e.target.value as StatusFilter)}>
                <option value="all">All statuses</option>
                <option value="active">Active only</option>
                <option value="suspended">Suspended only</option>
              </Select>

              <Select aria-label="Sort admins" value={sort} onChange={(e) => setSort(e.target.value as SortKey)}>
                <option value="attempts">Sort: Most tests taken</option>
                <option value="students">Sort: Most students</option>
                <option value="tests">Sort: Most tests created</option>
                <option value="recent">Sort: Recently added</option>
              </Select>
            </div>

            {admins.length === 0 ? (
              <Empty
                icon={Building2}
                title={query || status !== "all" ? "No admins match your filter" : "No college admins yet"}
                text={query || status !== "all" ? "Try clearing your search or status filter." : "Click Add college admin to onboard your first college."}
              />
            ) : (
              <>
                {/* Mobile cards */}
                <div className="space-y-3 lg:hidden">
                  {admins.map((a) => {
                    const isOpen = expandedId === a.id;
                    return (
                      <div key={a.id} className="rounded-xl border border-slate-200 bg-slate-50/40 p-3.5">
                        <button
                          type="button"
                          onClick={() => setExpandedId(isOpen ? null : a.id)}
                          className="flex w-full items-start gap-3 text-left"
                        >
                          <Avatar name={a.college || a.name} />
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <p className="truncate font-semibold text-slate-900">{a.college}</p>
                              <Badge tone={a.isActive ? "green" : "red"}>{a.isActive ? "Active" : "Suspended"}</Badge>
                            </div>
                            <p className="truncate text-xs font-medium text-slate-700">{a.name}</p>
                            <p className="truncate text-xs text-slate-500">
                              {a.email}{a.phone ? ` · ${a.phone}` : ""}
                            </p>
                            <div className="mt-2 flex flex-wrap gap-2 text-xs text-slate-600">
                              <span className="rounded-md bg-white px-2 py-0.5 font-mono ring-1 ring-slate-200">{a.studentCount} students</span>
                              <span className="rounded-md bg-white px-2 py-0.5 font-mono ring-1 ring-slate-200">
                                {a.testCount} tests ({a.publishedTestCount} live)
                              </span>
                              <span className="rounded-md bg-brand-50 px-2 py-0.5 font-mono font-semibold text-brand-700">
                                {a.attemptCount} taken
                              </span>
                            </div>
                          </div>
                          <ChevronRight className={`mt-1 h-4 w-4 shrink-0 text-slate-400 transition-transform ${isOpen ? "rotate-90 text-brand-600" : ""}`} />
                        </button>

                        <Expand open={isOpen}>
                          {isOpen && (
                            <div className="mt-3 border-t border-slate-200/70 pt-3">
                              <AdminTestsBreakdown adminId={a.id} />
                            </div>
                          )}
                        </Expand>

                        <div className="mt-3 flex flex-wrap items-center justify-end gap-2 border-t border-slate-200/70 pt-2.5">
                          <Button small variant="ghost" onClick={() => copyJoinLink(a)} className="mr-auto">
                            {copiedId === a.id ? <><Check className="h-3.5 w-3.5 text-emerald-600" /> Copied</> : <><Copy className="h-3.5 w-3.5" /> {a.inviteCode}</>}
                          </Button>
                          <Button small variant="ghost" onClick={() => setModalAdmin(a)}>
                            <Pencil className="h-3.5 w-3.5" /> Edit
                          </Button>
                          <Button small variant="ghost" onClick={() => void toggleActive(a)} className={a.isActive ? "text-amber-700 hover:bg-amber-50" : "text-emerald-700 hover:bg-emerald-50"}>
                            {a.isActive ? <><PauseCircle className="h-3.5 w-3.5" /> Suspend</> : <><PlayCircle className="h-3.5 w-3.5" /> Activate</>}
                          </Button>
                          <Button small variant="ghost" onClick={() => void deleteAdmin(a)} className="text-red-600 hover:bg-red-50">
                            <Trash2 className="h-3.5 w-3.5" /> Delete
                          </Button>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Desktop table */}
                <div className="hidden overflow-x-auto lg:block">
                  <table className="tbl min-w-[860px]">
                    <thead>
                      <tr>
                        <th>College &amp; Code</th>
                        <th>Admin Contact</th>
                        <th>Students</th>
                        <th>Tests (Live)</th>
                        <th>Tests Taken</th>
                        <th>Status</th>
                        <th />
                      </tr>
                    </thead>
                    <tbody>
                      {admins.map((a) => {
                        const isOpen = expandedId === a.id;
                        return (
                          <Fragment key={a.id}>
                            <tr className="cursor-pointer" onClick={() => setExpandedId(isOpen ? null : a.id)}>
                              <td>
                                <div className="flex items-center gap-3">
                                  <Avatar name={a.college || a.name} size={34} />
                                  <div className="min-w-0">
                                    <p className="truncate font-semibold text-slate-900">{a.college}</p>
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        copyJoinLink(a);
                                      }}
                                      title="Copy student signup link"
                                      className="mt-0.5 inline-flex items-center gap-1 rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] font-medium text-slate-600 hover:bg-brand-50 hover:text-brand-700"
                                    >
                                      {a.inviteCode}
                                      {copiedId === a.id ? <Check className="h-3 w-3 text-emerald-600" /> : <Copy className="h-3 w-3" />}
                                    </button>
                                  </div>
                                </div>
                              </td>
                              <td>
                                <p className="font-medium text-slate-900">{a.name}</p>
                                <p className="text-xs text-slate-500">
                                  {a.email}{a.phone ? <> · <span className="font-mono">{a.phone}</span></> : null}
                                </p>
                              </td>
                              <td className="font-mono font-semibold text-slate-800">{a.studentCount}</td>
                              <td className="font-mono text-slate-700">
                                {a.testCount}{" "}
                                {a.publishedTestCount > 0 && <Badge tone="green">{a.publishedTestCount} live</Badge>}
                              </td>
                              <td>
                                <span className="font-mono font-semibold text-brand-700">{a.attemptCount}</span>
                                {a.inProgressCount > 0 && (
                                  <span className="ml-2 font-mono text-xs text-amber-600">({a.inProgressCount} active)</span>
                                )}
                              </td>
                              <td>
                                <Badge tone={a.isActive ? "green" : "red"} live={a.inProgressCount > 0}>
                                  {a.isActive ? "Active" : "Suspended"}
                                </Badge>
                              </td>
                              <td className="text-right" onClick={(e) => e.stopPropagation()}>
                                <div className="inline-flex items-center gap-1.5">
                                  <Button small variant="ghost" onClick={() => setModalAdmin(a)} aria-label={`Edit ${a.name}`}>
                                    <Pencil className="h-3.5 w-3.5" />
                                  </Button>
                                  <Button
                                    small
                                    variant="ghost"
                                    onClick={() => void toggleActive(a)}
                                    className={a.isActive ? "text-amber-700 hover:bg-amber-50" : "text-emerald-700 hover:bg-emerald-50"}
                                  >
                                    {a.isActive ? "Suspend" : "Activate"}
                                  </Button>
                                  <Button
                                    small
                                    variant="ghost"
                                    onClick={() => void deleteAdmin(a)}
                                    aria-label={`Delete ${a.name}`}
                                    className="text-red-600 hover:bg-red-50"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </Button>
                                  <button
                                    type="button"
                                    aria-label={isOpen ? "Collapse details" : "Expand details"}
                                    onClick={() => setExpandedId(isOpen ? null : a.id)}
                                    className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"
                                  >
                                    <ChevronRight className={`h-4 w-4 transition-transform ${isOpen ? "rotate-90 text-brand-600" : ""}`} />
                                  </button>
                                </div>
                              </td>
                            </tr>
                            {isOpen && (
                              <tr>
                                <td colSpan={7} className="bg-slate-50/70 p-4">
                                  <AdminTestsBreakdown adminId={a.id} />
                                </td>
                              </tr>
                            )}
                          </Fragment>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </Panel>
        </>
      )}

      <Modal open={modalAdmin !== null} onClose={() => setModalAdmin(null)} label="College admin account" className="max-w-lg">
        {modalAdmin !== null && (
          <AdminAccountForm
            initial={modalAdmin === "new" ? undefined : modalAdmin}
            onClose={() => setModalAdmin(null)}
            onSaved={() => {
              setModalAdmin(null);
              void load();
            }}
          />
        )}
      </Modal>
    </>
  );
}

function KpiCard({
  icon: Icon,
  label,
  value,
  note,
  tone,
}: {
  icon: typeof Building2;
  label: string;
  value: number;
  note: string;
  tone: string;
}) {
  return (
    <SpringIn className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
      <div className="flex flex-col items-start gap-3 sm:flex-row sm:items-center">
        <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${tone}`}>
          <Icon className="h-5 w-5" />
        </span>
        <div className="min-w-0">
          <p className="label-mono truncate text-slate-500">{label}</p>
          <p className="mt-1 font-mono text-2xl font-bold leading-none text-slate-900">
            <CountUp value={value} />
          </p>
        </div>
      </div>
      <p className="mt-3 truncate text-xs text-slate-500">{note}</p>
    </SpringIn>
  );
}

function AdminTestsBreakdown({ adminId }: { adminId: string }) {
  const [items, setItems] = useState<AdminTestItem[] | null>(null);
  const [err, setErr] = useState("");

  useEffect(() => {
    let active = true;
    api<{ tests: AdminTestItem[] }>("GET", `/api/super-admin/admins/${adminId}/tests`).then((res) => {
      if (!active) return;
      if (!res.ok) return setErr(errorMessage(res));
      setItems(res.data.tests);
    });
    return () => {
      active = false;
    };
  }, [adminId]);

  if (err) return <ErrorText message={err} />;
  if (!items) return <div className="py-3 text-center"><Spinner /></div>;
  if (items.length === 0) return <p className="text-xs text-slate-500">This admin has not created any tests yet.</p>;

  return (
    <div className="space-y-2">
      <p className="font-mono text-[11px] font-semibold uppercase tracking-wider text-slate-500">
        Tests conducted ({items.length})
      </p>
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {items.map((t) => (
          <div key={t.id} className="rounded-xl border border-slate-200 bg-white p-3 text-xs">
            <div className="flex items-start justify-between gap-2">
              <p className="truncate font-semibold text-slate-900">{t.title}</p>
              <Badge tone={t.status === "PUBLISHED" ? "green" : t.status === "DRAFT" ? "gray" : "amber"}>
                {t.status.toLowerCase()}
              </Badge>
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-slate-600">
              <span>{t.questionCount} Qs</span>
              <span>{t.durationMin}m</span>
              <span className="font-semibold text-brand-700">{t.attemptsTaken} taken</span>
              {t.attemptsLive > 0 && <span className="text-amber-600">{t.attemptsLive} live</span>}
            </div>
            <p className="mt-1.5 text-[11px] text-slate-400">Created {formatDate(t.createdAt)}</p>
          </div>
        ))}
      </div>
    </div>
  );
}

function AdminAccountForm({
  initial,
  onClose,
  onSaved,
}: {
  initial?: AdminRow;
  onClose: () => void;
  onSaved: () => void;
}) {
  const toast = useToast();
  const isEdit = Boolean(initial);
  const [name, setName] = useState(initial?.name ?? "");
  const [college, setCollege] = useState(initial?.college ?? "");
  const [email, setEmail] = useState(initial?.email ?? "");
  const [phone, setPhone] = useState(initial?.phone ?? "");
  const [inviteCode, setInviteCode] = useState(initial?.inviteCode ?? "");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [serverError, setServerError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const errs: Record<string, string> = {};
    if (!name.trim()) errs.name = "Admin name is required.";
    if (!college.trim()) errs.college = "College name is required.";
    if (!EMAIL_RE.test(email.trim())) errs.email = "Enter a valid email address.";
    const cleanPhone = phone.replace(/[\s\-().]/g, "");
    if (!/^\+?\d{8,15}$/.test(cleanPhone)) errs.phone = "Enter 8 to 15 digits.";
    if (inviteCode.trim() && !/^[A-Za-z0-9_-]{3,24}$/.test(inviteCode.trim())) {
      errs.inviteCode = "3–24 letters, numbers, - or _.";
    }
    setErrors(errs);
    if (Object.keys(errs).length) return;

    setBusy(true);
    setServerError("");
    const payload = {
      name: name.trim(),
      college: college.trim(),
      email: email.trim(),
      phone: cleanPhone,
      ...(inviteCode.trim() ? { inviteCode: inviteCode.trim().toUpperCase() } : {}),
    };
    const res = isEdit
      ? await api("PATCH", `/api/super-admin/admins/${initial!.id}`, payload)
      : await api("POST", "/api/super-admin/admins", payload);
    setBusy(false);
    if (!res.ok) return setServerError(errorMessage(res));
    toast(isEdit ? `Updated ${college.trim()} admin.` : `Created admin account for ${college.trim()}.`);
    onSaved();
  }

  return (
    <div>
      <div className="mb-4 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-50 text-brand-600">
            <Building2 className="h-4 w-4" />
          </span>
          <div>
            <h2 className="text-lg font-semibold text-slate-900">{isEdit ? "Edit college admin" : "Add college admin"}</h2>
            <p className="text-xs text-slate-500">Creates a separate isolated admin account for a college.</p>
          </div>
        </div>
        <button type="button" aria-label="Close" onClick={onClose} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600">
          <X className="h-4 w-4" />
        </button>
      </div>

      <form onSubmit={submit} className="space-y-4" noValidate>
        <div>
          <Field label="College / Institute name" value={college} onChange={(e) => setCollege(e.target.value)} maxLength={160} placeholder="e.g. Raghu Engineering College" />
          <FieldError message={errors.college} />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <Field label="Admin full name" value={name} onChange={(e) => setName(e.target.value)} maxLength={120} />
            <FieldError message={errors.name} />
          </div>
          <div>
            <Field label="Phone number (login password)" value={phone} onChange={(e) => setPhone(e.target.value)} maxLength={25} placeholder="10–15 digits" />
            <FieldError message={errors.phone} />
          </div>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <Field label="Email (unique)" type="email" value={email} onChange={(e) => setEmail(e.target.value)} maxLength={254} />
            <FieldError message={errors.email} />
          </div>
          <div>
            <Field
              label="Invite code (optional)"
              value={inviteCode}
              onChange={(e) => setInviteCode(e.target.value)}
              maxLength={24}
              placeholder="Auto-generated if blank"
            />
            <FieldError message={errors.inviteCode} />
          </div>
        </div>
        <ErrorText message={serverError} />
        <div className="flex flex-col gap-2 pt-1 sm:flex-row sm:items-center">
          <Button type="submit" variant="primary" className="w-full sm:w-auto" busy={busy}>
            {isEdit ? "Save changes" : "Create admin account"}
          </Button>
          <Button type="button" className="w-full sm:w-auto" onClick={onClose}>
            Cancel
          </Button>
        </div>
      </form>
    </div>
  );
}
