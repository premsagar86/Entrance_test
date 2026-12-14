import Link from "next/link";
import { redirect } from "next/navigation";
import { BookOpen, FileText, FileUp, Users, type LucideIcon } from "lucide-react";
import { backendGet } from "@/lib/backend";
import { PageHeader, Panel } from "@/components/admin";
import { CountUp, SpringIn } from "@/components/motion";

export const dynamic = "force-dynamic";

const DAYS = 14;

const ACCENTS = {
  violet: { tile: "from-orange-600 to-rose-500", card: "to-orange-50/70", line: "#f97316" },
  blue: { tile: "from-brand-600 to-amber-500", card: "to-brand-50/80", line: "#ea580c" },
  emerald: { tile: "from-emerald-600 to-teal-400", card: "to-emerald-50/70", line: "#059669" },
  amber: { tile: "from-amber-500 to-orange-400", card: "to-amber-50/70", line: "#d97706" },
} as const;

interface OverviewResponse {
  students: number;
  tests: number;
  published: number;
  attempts: number;
  buckets: number[];
  totalScored: number;
  passed: number;
  failed: number;
  passRate: number;
  passPercent: number;
  days: string[];
  attemptsPerDay: number[];
  studentsPerDay: number[];
  testsPerDay: number[];
  publishedPerDay: number[];
  attemptsInWindow: number;
  live: { id: string; title: string; endAt: string | null; _count: { assignments: number; attempts: number } }[];
  upcoming: { id: string; title: string; startAt: string | null; durationMin: number; _count: { assignments: number } }[];
}

function Sparkline({ values, color, label }: { values: number[]; color: string; label: string }) {
  const w = 120;
  const h = 32;
  const max = Math.max(1, ...values);
  const step = w / (values.length - 1);
  const pts = values.map((v, i) => [i * step, h - 3 - (v / max) * (h - 8)] as const);
  const line = pts.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`).join(" ");
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="h-8 w-full" preserveAspectRatio="none" role="img" aria-label={label}>
      <path d={`${line} L${w} ${h} L0 ${h} Z`} fill={color} opacity="0.12" />
      <path d={line} fill="none" stroke={color} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

const fmtDate = (d: Date | string) => new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
const fmtDateTime = (d: Date | string) =>
  `${fmtDate(d)}, ${new Date(d).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}`;

export default async function AdminHome() {
  const res = await backendGet<OverviewResponse>("/api/admin/overview");
  if (!res.ok && res.status === 401) redirect("/admin/login");
  const now = new Date();
  const emptyDays = Array.from({ length: DAYS }, (_, i) => {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - (DAYS - 1 - i)));
    return d.toISOString();
  });
  const data: OverviewResponse = res.ok
    ? res.data
    : {
        students: 0,
        tests: 0,
        published: 0,
        attempts: 0,
        buckets: Array.from({ length: 10 }, () => 0),
        totalScored: 0,
        passed: 0,
        failed: 0,
        passRate: 0,
        passPercent: 40,
        days: emptyDays,
        attemptsPerDay: Array.from({ length: DAYS }, () => 0),
        studentsPerDay: Array.from({ length: DAYS }, () => 0),
        testsPerDay: Array.from({ length: DAYS }, () => 0),
        publishedPerDay: Array.from({ length: DAYS }, () => 0),
        attemptsInWindow: 0,
        live: [],
        upcoming: [],
      };

  const {
    students,
    tests,
    published,
    attempts,
    buckets,
    totalScored,
    passed,
    failed,
    passRate,
    passPercent: PASS_PERCENT,
    attemptsPerDay,
    studentsPerDay,
    testsPerDay,
    publishedPerDay,
    attemptsInWindow,
    live,
    upcoming,
  } = data;
  const days = data.days.map((iso) => ({ key: iso.slice(0, 10), label: fmtDate(iso) }));
  const maxBucket = Math.max(1, ...buckets);
  const maxDay = Math.max(1, ...attemptsPerDay);

  const stats: { label: string; value: number; icon: LucideIcon; accent: keyof typeof ACCENTS; series: number[]; note: string }[] = [
    { label: "Students", value: students, icon: Users, accent: "violet", series: studentsPerDay, note: "added, last 14 days" },
    { label: "Tests", value: tests, icon: BookOpen, accent: "blue", series: testsPerDay, note: "created, last 14 days" },
    { label: "Published", value: published, icon: FileText, accent: "emerald", series: publishedPerDay, note: "published, last 14 days" },
    { label: "Submissions", value: attempts, icon: FileUp, accent: "amber", series: attemptsPerDay, note: "started, last 14 days" },
  ];

  // Attempts area chart geometry.
  const cw = 560;
  const ch = 220;
  const px = 8;
  const py = 14;
  const cstep = (cw - px * 2) / (DAYS - 1);
  const cpts = attemptsPerDay.map((v, i) => [px + i * cstep, ch - py - (v / maxDay) * (ch - py * 2)] as const);
  const cline = cpts.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`).join(" ");

  return (
    <>
      <PageHeader
        title="Dashboard"
        subtitle={`Overview for ${now.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric" })}.`}
        action={
          <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-50 px-2.5 py-1 font-mono text-[11px] font-semibold uppercase tracking-wider text-brand-600 ring-1 ring-brand-200">
            <span className="h-2 w-2 rounded-full bg-brand-500" /> Live
          </span>
        }
      />

      {/* KPI row */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {stats.map(({ label, value, icon: Icon, accent, series, note }, i) => {
          const total = series.reduce((s, n) => s + n, 0);
          return (
            <SpringIn key={label} delay={i * 0.04} className={`card-hover rounded-2xl border border-orange-100 bg-gradient-to-br from-surface ${ACCENTS[accent].card} p-5 shadow-[0_2px_16px_-4px_rgba(234,88,12,0.14)]`}>
              <div className="flex items-center gap-4">
                <span className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br text-white shadow-sm ${ACCENTS[accent].tile}`}>
                  <Icon className="h-5 w-5" />
                </span>
                <div>
                  <p className="label-mono text-slate-500">{label}</p>
                  <p className="mt-1 font-mono text-3xl font-bold tracking-tight text-slate-900"><CountUp value={value} /></p>
                </div>
              </div>
              <div className="mt-4">
                <Sparkline values={series} color={ACCENTS[accent].line} label={`${label} trend, ${total} ${note}`} />
                <p className="mt-1 text-xs text-slate-500"><span className="font-semibold text-slate-700">{total}</span> {note}</p>
              </div>
            </SpringIn>
          );
        })}
      </div>

      {/* Trend + pass rate */}
      <div className="mt-6 grid gap-4 lg:grid-cols-3">
        <Panel index={4} title="Attempts, last 14 days" description={`${attemptsInWindow} tests started`} className="lg:col-span-2">
          <svg viewBox={`0 0 ${cw} ${ch}`} className="h-48 w-full sm:h-64" preserveAspectRatio="none" role="img" aria-label={`Attempts started per day: ${days.map((d, i) => `${d.label} ${attemptsPerDay[i]}`).join(", ")}`}>
            {[0.25, 0.5, 0.75].map((f) => (
              <line key={f} x1={px} x2={cw - px} y1={py + (ch - py * 2) * f} y2={py + (ch - py * 2) * f} stroke="#fed7aa" strokeWidth="1" strokeDasharray="4 4" vectorEffect="non-scaling-stroke" />
            ))}
            <path d={`${cline} L${cpts[DAYS - 1][0]} ${ch - py} L${cpts[0][0]} ${ch - py} Z`} fill="#ea580c" opacity="0.14" />
            <path d={cline} fill="none" stroke="#ea580c" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
            {cpts.map(([x, y], i) => (
              <circle key={i} cx={x} cy={y} r="4" fill="#fffdf9" stroke="#ea580c" strokeWidth="2" vectorEffect="non-scaling-stroke">
                <title>{`${days[i].label}: ${attemptsPerDay[i]}`}</title>
              </circle>
            ))}
          </svg>
          <div className="mt-2 flex justify-between font-mono text-xs text-slate-400">
            <span>{days[0].label}</span>
            <span>peak {Math.max(...attemptsPerDay)} per day</span>
            <span>{days[DAYS - 1].label}</span>
          </div>
        </Panel>

        <Panel index={5} title="Pass rate" description={`Submissions scoring ${PASS_PERCENT}% or more`}>
          <div className="flex flex-col items-center gap-4 py-2">
            <svg viewBox="0 0 120 120" className="h-40 w-40 sm:h-48 sm:w-48" role="img" aria-label={`Pass rate ${passRate}%`}>
              <circle cx="60" cy="60" r="50" fill="none" strokeWidth="12" className="stroke-slate-100" />
              <circle cx="60" cy="60" r="50" fill="none" strokeWidth="12" strokeLinecap="round" className="stroke-brand-600" pathLength={100} strokeDasharray={`${passRate} 100`} transform="rotate(-90 60 60)" />
              <text x="60" y="68" textAnchor="middle" className="fill-slate-900 font-mono text-[26px] font-bold">{passRate}%</text>
            </svg>
            <div className="grid w-full grid-cols-2 gap-3 text-center text-sm">
              <div className="rounded-xl bg-emerald-50 px-3 py-2"><p className="font-mono text-xl font-bold text-emerald-700">{passed}</p><p className="text-xs text-emerald-700/80">passed</p></div>
              <div className="rounded-xl bg-slate-100 px-3 py-2"><p className="font-mono text-xl font-bold text-slate-700">{failed}</p><p className="text-xs text-slate-500">did not pass</p></div>
            </div>
          </div>
        </Panel>
      </div>

      {/* Distribution + live and upcoming */}
      <div className="mt-6 grid gap-4 lg:grid-cols-3">
        <Panel index={6} title="Score distribution" description={`Submissions by percentage score (${totalScored} scored)`} className="lg:col-span-2">
          {totalScored === 0 ? (
            <p className="py-16 text-center text-sm text-slate-500">No submissions yet.</p>
          ) : (
            <>
              <div className="flex h-48 items-end gap-1 sm:h-64 sm:gap-2" role="img" aria-label={`Score distribution: ${buckets.map((n, i) => `${i * 10}-${i * 10 + 10}%: ${n}`).join(", ")}`}>
                {buckets.map((n, i) => (
                  <div key={i} className="flex h-full flex-1 flex-col items-center justify-end gap-1.5" title={`${i * 10}-${i * 10 + 10}%: ${n}`}>
                    <span className="font-mono text-xs font-semibold text-slate-600">{n || ""}</span>
                    <div className={`w-full rounded-t-lg ${i * 10 >= PASS_PERCENT ? "bg-emerald-500" : "bg-slate-300"}`} style={{ height: `${Math.max(n ? 8 : 3, (n / maxBucket) * 160)}px`, opacity: n ? 1 : 0.4 }} />
                  </div>
                ))}
              </div>
              <div className="mt-2 flex gap-1 font-mono text-[10px] text-slate-400 sm:gap-2 sm:text-[11px]">
                {buckets.map((_, i) => (
                  <span key={i} className="flex-1 text-center">{i * 10}</span>
                ))}
              </div>
              <p className="mt-3 flex items-center gap-4 text-xs text-slate-500">
                <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-emerald-500" /> Pass ({PASS_PERCENT}%+)</span>
                <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-slate-300" /> Below pass mark</span>
              </p>
            </>
          )}
        </Panel>

        <div className="flex flex-col gap-4">
          <Panel index={7} title="Live now" description="Published tests whose window is open">
            {live.length === 0 ? (
              <p className="text-sm text-slate-500">No test is running right now.</p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {live.map((t) => (
                  <li key={t.id} className="flex items-center justify-between gap-3 py-2.5">
                    <div className="min-w-0">
                      <Link href={`/admin/tests/${t.id}`} className="block truncate font-medium text-slate-900 hover:text-brand-600">{t.title}</Link>
                      <p className="text-xs text-slate-500">{t.endAt ? `Closes ${fmtDateTime(t.endAt)}` : "No end time"} · {t._count.assignments} assigned</p>
                    </div>
                    <span className="shrink-0 rounded-full bg-emerald-50 px-2.5 py-0.5 font-mono text-xs font-medium text-emerald-700 ring-1 ring-emerald-200">{t._count.attempts} taking</span>
                  </li>
                ))}
              </ul>
            )}
          </Panel>

          <Panel index={8} title="Upcoming" description="Next scheduled tests" className="flex-1">
            {upcoming.length === 0 ? (
              <p className="text-sm text-slate-500">Nothing scheduled. Publish a test with a start time to see it here.</p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {upcoming.map((t) => (
                  <li key={t.id} className="py-2.5">
                    <Link href={`/admin/tests/${t.id}`} className="block truncate font-medium text-slate-900 hover:text-brand-600">{t.title}</Link>
                    <p className="text-xs text-slate-500">{t.startAt ? fmtDateTime(t.startAt) : ""} · {t.durationMin} min · {t._count.assignments} assigned</p>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>
      </div>
    </>
  );
}
