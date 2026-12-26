"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { AlertTriangle, Bookmark, CheckCircle2, Check, ChevronLeft, ChevronRight, Clock, CloudOff, Loader2, Maximize2, Send, ShieldAlert } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { api, errorMessage, invalidateApiCache, peekApi, type ApiResult } from "@/lib/client-api";
import { countdownTone, effectiveTestMs, formatCountdown, useServerNow } from "@/lib/countdown";
import type { EventType } from "@/lib/attempt-events";
import { clearPendingAnswers, mergeRecoveredAnswers, readPendingAnswers, writePendingAnswers } from "@/lib/pending-answers";
import { useStudentLiveUpdates } from "@/lib/live-updates";
import { useTabGuard } from "@/lib/tab-guard";
import { Button, Spinner } from "@/components/admin";
import { Modal } from "@/components/Modal";
import { SPRING_SOFT, SPRING_UI, SpringIn } from "@/components/motion";
import { ErrorText, Logo } from "@/components/ui";

const emptySubscribe = () => () => {};

interface TestInfo {
  id: string;
  title: string;
  durationMin: number;
  questionCount: number;
  startAt: string | null;
  endAt: string | null;
  expiresAt?: string | null;
  tabSwitchGuard?: boolean;
  state: "upcoming" | "open" | "closed" | "in_progress" | "submitted" | "expired";
  attemptId: string | null;
}
interface RunQuestion {
  id: string;
  text: string;
  options: string[];
  marks: number;
}
interface StartResponse {
  attemptId: string;
  title: string;
  expiresAt: string;
  serverNow: number;
  resumed?: boolean;
  violationCount?: number;
  maxWarnings?: number;
  tabSwitchGuard?: boolean;
  questions: RunQuestion[];
  answers: Record<string, number | null>;
}

const DEFAULT_MAX_WARNINGS = 3;
const VIOLATION_COOLDOWN_MS = 1500;

function needsDesktopFullscreen(): boolean {
  if (typeof window === "undefined" || typeof document === "undefined") return false;
  return (
    Boolean(document.documentElement.requestFullscreen) &&
    !window.matchMedia("(pointer: coarse)").matches &&
    window.innerWidth >= 768
  );
}

type Phase = "loading" | "intro" | "blocked" | "starting" | "running" | "submitting";
type SaveState = "saved" | "saving" | "unsaved" | "offline" | "signedout";

const LETTERS = "ABCDEF";
const AUTOSAVE_MS = 20_000;
const AUTOSAVE_DEBOUNCE_MS = 4_000;
const EVENTS_FLUSH_MS = 25_000;
const AUTO_SUBMIT_JITTER_MS = 3_500;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** Backoff with jitter so 1000 clients do not retry in lockstep. */
const backoff = (attempt: number, capMs = 15_000) => Math.min(capMs, 1000 * 2 ** attempt) * (0.5 + Math.random() * 0.5);
const transient = (status: number) => status === 0 || status === 429 || status >= 500;

/** Retries network errors, 429 and 5xx a few times with jittered backoff. */
async function withRetry<T>(fn: () => Promise<ApiResult<T>>, tries = 6): Promise<ApiResult<T>> {
  let res = await fn();
  for (let i = 0; i < tries && !res.ok && transient(res.status); i++) {
    await sleep(backoff(i));
    res = await fn();
  }
  return res;
}

function fmt(ms: number): string {
  return formatCountdown(ms);
}

const CONTINUE_COUNTED_PREFIX = "aptitude:continue-counted:";
const EXIT_COUNTED_PREFIX = "aptitude:exit-counted:";

export function TestRunner({ testId }: { testId: string }) {
  const router = useRouter();
  const [phase, setPhase] = useState<Phase>("loading");
  const [info, setInfo] = useState<TestInfo | null>(null);
  const [error, setError] = useState("");

  const [questions, setQuestions] = useState<RunQuestion[]>([]);
  const [answers, setAnswers] = useState<Record<string, number | null>>({});
  const [marked, setMarked] = useState<Set<string>>(new Set());
  const [current, setCurrent] = useState(0);
  const [expiresAt, setExpiresAt] = useState(0);
  const [remaining, setRemaining] = useState(0);
  const [save, setSave] = useState<SaveState>("saved");
  const [confirming, setConfirming] = useState(false);
  const [submitError, setSubmitError] = useState("");
  const [warnings, setWarnings] = useState(0);
  const [maxWarnings, setMaxWarnings] = useState(DEFAULT_MAX_WARNINGS);
  const [warningModal, setWarningModal] = useState<{ count: number; max: number; reason: string; needsFullscreen: boolean } | null>(null);
  const [guardNotice, setGuardNotice] = useState("");
  const [submitMode, setSubmitMode] = useState<"manual" | "expired" | "violations">("manual");
  const [guardEnabled, setGuardEnabled] = useState(true);
  const [introOffsetMs, setIntroOffsetMs] = useState<number>(() => {
    const c = peekApi<{ serverNow?: number }>("/api/student/tests");
    return typeof c?.data.serverNow === "number" ? c.data.serverNow - Date.now() : 0;
  });
  const desktopFullscreen = useSyncExternalStore(emptySubscribe, needsDesktopFullscreen, () => false);

  const offset = useRef(0); // serverNow - clientNow, so the timer follows the server clock
  const pending = useRef(new Map<string, number | null>());
  const pendingEvents = useRef<EventType[]>([]);
  const flushing = useRef(false);
  const autoSubmitted = useRef(false);
  const attemptRef = useRef("");
  const saveTimer = useRef<number>();
  const failures = useRef(0);
  const nextTry = useRef(0);
  const submitting = useRef(false);
  const lastViolationAt = useRef(0);
  const warningsRef = useRef(0);
  const maxWarningsRef = useRef(DEFAULT_MAX_WARNINGS);
  const violationSubmitted = useRef(false);
  const exitViolationSent = useRef(false);
  const warningOpenRef = useRef(false);
  const knownAttemptIdRef = useRef<string | null>(null);
  const guardEnabledRef = useRef(true);
  const reportViolationRef = useRef<(type: EventType, reason: string) => void>(() => {});
  const introNowMs = useServerNow(
    introOffsetMs,
    phase === "intro" && Boolean(info && ((info.state === "in_progress" && info.expiresAt) || info.endAt)),
    1000,
  );

  const { extraTabs, requestCloseOtherTabs } = useTabGuard("exam", {
    testId,
    enabled: guardEnabled && phase !== "blocked" && phase !== "submitting",
    onExtraTabOpened: () => {
      if (guardEnabledRef.current && phase === "running") {
        reportViolationRef.current("DUPLICATE_TAB", "Another platform tab was opened during the exam.");
      }
    },
  });

  const begin = useCallback(async (jitter = false) => {
    setPhase("starting");
    setError("");
    // Short start-burst spread without a multi-second stall on click.
    if (jitter) await sleep(Math.random() * 400);
    let resumeCounted = false;
    try {
      const key = `${CONTINUE_COUNTED_PREFIX}${testId}`;
      const rawTs = localStorage.getItem(key);
      if (rawTs) {
        localStorage.removeItem(key);
        if (Date.now() - Number(rawTs) < 5 * 60_000) resumeCounted = true;
      }
      if (!resumeCounted && knownAttemptIdRef.current) {
        const exitKey = `${EXIT_COUNTED_PREFIX}${knownAttemptIdRef.current}`;
        const rawExit = localStorage.getItem(exitKey);
        if (rawExit) {
          localStorage.removeItem(exitKey);
          if (Date.now() - Number(rawExit) < 30 * 60_000) resumeCounted = true;
        }
      }
    } catch {}
    const res = await withRetry(() =>
      api<StartResponse>("POST", `/api/student/tests/${testId}/start`, resumeCounted ? { resumeCounted: true } : undefined),
    );
    if (!res.ok) {
      const finished = (res.data as { finished?: boolean; attemptId?: string }).finished;
      if (finished && (res.data as { attemptId?: string }).attemptId) return router.replace(`/result/${(res.data as { attemptId: string }).attemptId}`);
      setError(errorMessage(res, "Could not start the test."));
      return setPhase("blocked");
    }
    const d = res.data;
    const guard = d.tabSwitchGuard ?? true;
    guardEnabledRef.current = guard;
    setGuardEnabled(guard);
    try {
      localStorage.removeItem(`${EXIT_COUNTED_PREFIX}${d.attemptId}`);
    } catch {}
    offset.current = d.serverNow - Date.now();
    attemptRef.current = d.attemptId;
    const initialWarnings = d.violationCount ?? 0;
    const serverMax = d.maxWarnings ?? DEFAULT_MAX_WARNINGS;
    warningsRef.current = initialWarnings;
    maxWarningsRef.current = serverMax;
    setWarnings(initialWarnings);
    setMaxWarnings(serverMax);
    if (guard && (d.resumed || initialWarnings > 0) && initialWarnings > 0 && initialWarnings <= serverMax) {
      lastViolationAt.current = Date.now();
      setWarningModal({
        count: initialWarnings,
        max: serverMax,
        reason: "Leaving or switching away from the exam was recorded as a warning.",
        needsFullscreen: needsDesktopFullscreen() && !document.fullscreenElement,
      });
    } else if (!guard) {
      setWarningModal(null);
    }
    const { merged, recovered } = mergeRecoveredAnswers(
      d.answers ?? {},
      readPendingAnswers(d.attemptId),
      d.questions.map((x) => x.id),
    );
    pending.current = recovered;
    writePendingAnswers(d.attemptId, recovered);
    setQuestions(d.questions);
    setAnswers(merged);
    setSave(recovered.size > 0 ? "unsaved" : "saved");
    setExpiresAt(new Date(d.expiresAt).getTime());
    exitViolationSent.current = false;
    setPhase("running");
  }, [router, testId]);

  // ---- load test info (decides which screen to show) ----
  useEffect(() => {
    let handledCached = false;
    const applyTest = (t: TestInfo) => {
      const guard = t.tabSwitchGuard ?? true;
      guardEnabledRef.current = guard;
      setGuardEnabled(guard);
      knownAttemptIdRef.current = t.attemptId;
      setInfo(t);
      if ((t.state === "submitted" || t.state === "expired") && t.attemptId) {
        router.replace(`/result/${t.attemptId}`);
        return true;
      }
      if (t.state === "in_progress") {
        if (!guard || !needsDesktopFullscreen() || Boolean(document.fullscreenElement)) {
          void begin();
        } else {
          setPhase("intro");
        }
        return true;
      }
      setPhase(t.state === "open" ? "intro" : "blocked");
      if (t.state === "upcoming") setError("This test has not opened yet.");
      if (t.state === "closed") setError("This test is closed.");
      return false;
    };

    const cached = peekApi<{ items: TestInfo[]; serverNow?: number }>("/api/student/tests");
    if (typeof cached?.data.serverNow === "number") {
      offset.current = cached.data.serverNow - Date.now();
    }
    const cachedMatch = cached?.data.items.find((x) => x.id === testId);
    if (cachedMatch) {
      handledCached = applyTest(cachedMatch);
    }

    withRetry(() => api<{ items: TestInfo[]; serverNow?: number }>("GET", "/api/student/tests")).then((res) => {
      if (typeof res.data.serverNow === "number") {
        const delta = res.data.serverNow - Date.now();
        offset.current = delta;
        setIntroOffsetMs(delta);
      }
      if (handledCached) return;
      if (!res.ok) {
        setError(errorMessage(res));
        return setPhase("blocked");
      }
      const t = res.data.items.find((x) => x.id === testId);
      if (!t) {
        setError("This test was not found, or it has not been assigned to you.");
        return setPhase("blocked");
      }
      applyTest(t);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [testId]);

  async function enterFullscreenAndStart() {
    setGuardNotice("");
    if (guardEnabled) {
      if (extraTabs > 0) {
        setGuardNotice(`Close ${extraTabs} other open platform tab${extraTabs === 1 ? "" : "s"} before starting.`);
        return;
      }
      if (needsDesktopFullscreen() && !document.fullscreenElement) {
        try {
          await document.documentElement.requestFullscreen();
        } catch {
          setGuardNotice("Fullscreen permission is required on desktop to start and take this test.");
          return;
        }
      }
    }
    void begin(info?.state !== "in_progress");
  }

  // React immediately when admin stops, opens, assigns, or updates the test live.
  const syncLiveTestState = useCallback(() => {
    if (phase === "submitting" || submitting.current) return;
    api<{ items: TestInfo[] }>("GET", "/api/student/tests").then((res) => {
      if (!res.ok) return;
      const t = res.data.items.find((x) => x.id === testId);
      if (!t || t.state === "closed") {
        if (typeof document !== "undefined" && document.fullscreenElement) {
          void document.exitFullscreen().catch(() => {});
        }
        const finishedId = attemptRef.current || t?.attemptId;
        if (finishedId) {
          clearPendingAnswers(finishedId);
          router.replace(`/result/${finishedId}`);
        } else {
          setError("This test was stopped by the administrator.");
          setPhase("blocked");
        }
        return;
      }
      if ((t.state === "submitted" || t.state === "expired") && t.attemptId) {
        if (typeof document !== "undefined" && document.fullscreenElement) {
          void document.exitFullscreen().catch(() => {});
        }
        clearPendingAnswers(t.attemptId);
        router.replace(`/result/${t.attemptId}`);
        return;
      }
      const nextGuard = t.tabSwitchGuard ?? true;
      guardEnabledRef.current = nextGuard;
      setGuardEnabled(nextGuard);
      if (!nextGuard) setWarningModal(null);

      if (phase === "blocked") {
        setInfo(t);
        if (t.state === "open") {
          setError("");
          setPhase("intro");
        } else if (t.state === "in_progress") {
          setError("");
          if (!nextGuard || !needsDesktopFullscreen() || Boolean(document.fullscreenElement)) {
            void begin();
          } else {
            setPhase("intro");
          }
        } else if (t.state === "upcoming") {
          setError("This test has not opened yet.");
        }
        return;
      }

      if (phase === "intro") {
        setInfo(t);
        if (t.state === "upcoming") {
          setError("This test has not opened yet.");
          setPhase("blocked");
        }
      }
    });
  }, [begin, phase, router, testId]);

  useStudentLiveUpdates(["tests"], syncLiveTestState);

  // ---- autosave ----
  const flush = useCallback(async (force = false, keepalive = false): Promise<boolean> => {
    if (flushing.current) return false;
    if (pending.current.size === 0) return true;
    if (!force && Date.now() < nextTry.current) return false; // backing off after a failure
    flushing.current = true;
    setSave("saving");
    const batch = new Map(pending.current);
    const res = await api<{ expired?: boolean; serverNow?: number }>(
      "PUT",
      `/api/student/attempts/${attemptRef.current}/answers`,
      { answers: Array.from(batch, ([questionId, selectedOption]) => ({ questionId, selectedOption })) },
      { keepalive },
    );
    flushing.current = false;
    if (res.ok) {
      failures.current = 0;
      nextTry.current = 0;
      if (typeof res.data.serverNow === "number") offset.current = res.data.serverNow - Date.now(); // re-sync the timer
      // Keep entries that changed again while this request was in flight.
      batch.forEach((v, k) => {
        if (pending.current.get(k) === v) pending.current.delete(k);
      });
      writePendingAnswers(attemptRef.current, pending.current);
      setSave(pending.current.size ? "unsaved" : "saved");
      return true;
    }
    if (res.status === 409) {
      clearPendingAnswers(attemptRef.current);
      router.replace(`/result/${attemptRef.current}`); // time is up or already submitted
      return false;
    }
    failures.current += 1;
    nextTry.current = Date.now() + backoff(failures.current);
    setSave(res.status === 401 ? "signedout" : res.status === 0 ? "offline" : "unsaved");
    return false;
  }, [router]);

  useEffect(() => {
    if (phase !== "running") return;
    if (pending.current.size > 0) void flush(true);
    const t = setInterval(() => void flush(), AUTOSAVE_MS);
    // Save immediately when the tab is hidden or closed, and when the connection returns.
    const now = () => void flush(true, true);
    const onVis = () => { if (document.visibilityState === "hidden") now(); };
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("pagehide", now);
    window.addEventListener("online", now);
    return () => {
      clearInterval(t);
      window.clearTimeout(saveTimer.current);
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("pagehide", now);
      window.removeEventListener("online", now);
    };
  }, [phase, flush]);

  const flushEvents = useCallback(async (keepalive = false) => {
    if (!attemptRef.current || pendingEvents.current.length === 0) return;
    const batch = pendingEvents.current.splice(0, 50);
    await api("POST", `/api/student/attempts/${attemptRef.current}/events`, { events: batch.map((type) => ({ type })) }, { keepalive });
  }, []);

  // ---- submit ----
  const submit = useCallback(async () => {
    if (submitting.current) return; // a click and the auto-submit must not overlap
    submitting.current = true;
    window.clearTimeout(saveTimer.current);
    setSubmitError("");
    setPhase("submitting");
    const auto = autoSubmitted.current;
    // Best-effort final save of the last answers.
    for (let i = 0; i < 3 && pending.current.size > 0; i++) {
      if (await flush(true)) break;
      await sleep(800);
    }
    if (pending.current.size > 0 && !auto) {
      setSubmitError("Your last answers could not be saved. Check your connection and try again.");
      setPhase("running");
      submitting.current = false;
      return;
    }
    void flushEvents(true);
    // Spread auto-submit bursts when everyone's timer hits zero at the same second.
    if (auto) await sleep(Math.random() * AUTO_SUBMIT_JITTER_MS);
    // When time is up we keep retrying until the server confirms; a manual submit gives up after a few tries.
    for (let i = 0; ; i++) {
      const res = await api("POST", `/api/student/attempts/${attemptRef.current}/submit`);
      // 409 = already finished by the server; either way the result page is the right place to go.
      if (res.ok || res.status === 409) {
        clearPendingAnswers(attemptRef.current);
        if (typeof document !== "undefined" && document.fullscreenElement) {
          void document.exitFullscreen().catch(() => {});
        }
        return void router.replace(`/result/${attemptRef.current}`);
      }
      if (!auto && i >= 3) {
        setSubmitError(errorMessage(res, "Could not submit."));
        setPhase("running");
        submitting.current = false;
        return;
      }
      setSubmitError(res.status === 401 ? "Your session expired. Sign in again in a new tab; your answers are safe and this will keep retrying." : "Submitting... retrying. Do not close this page.");
      await sleep(backoff(i, 8000));
    }
  }, [flush, flushEvents, router]);

  // ---- timer ----
  useEffect(() => {
    if (phase !== "running") return;
    const tick = () => {
      const left = expiresAt - (Date.now() + offset.current);
      setRemaining(left);
      if (left <= 0 && !autoSubmitted.current) {
        autoSubmitted.current = true;
        setSubmitMode("expired");
        submit();
      }
    };
    tick();
    const t = setInterval(tick, 500);
    return () => clearInterval(t);
  }, [phase, expiresAt, submit]);

  // ---- warn before leaving ----
  useEffect(() => {
    if (phase !== "running") return;
    const h = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, [phase]);

  // ---- integrity log & 3-warning enforcement (autosave & auto-submit on 4th violation) ----
  const reportViolation = useCallback(
    async (type: EventType, reason: string) => {
      if (!guardEnabledRef.current || phase !== "running" || !attemptRef.current || submitting.current || violationSubmitted.current || warningOpenRef.current) return;
      const now = Date.now();
      if (now - lastViolationAt.current < VIOLATION_COOLDOWN_MS) return;
      lastViolationAt.current = now;

      // Always flush pending answers first so no work is lost on warning or forced submit.
      void flush(true, true);

      const optimisticCount = warningsRef.current + 1;
      warningsRef.current = optimisticCount;
      setWarnings(optimisticCount);

      const res = await api<{ violationCount?: number; maxWarnings?: number; autoSubmitted?: boolean }>(
        "POST",
        `/api/student/attempts/${attemptRef.current}/events`,
        { type },
        { keepalive: true },
      );

      const count = res.ok && typeof res.data.violationCount === "number" ? res.data.violationCount : optimisticCount;
      const max = res.ok && typeof res.data.maxWarnings === "number" ? res.data.maxWarnings : maxWarningsRef.current;
      warningsRef.current = count;
      maxWarningsRef.current = max;
      setWarnings(count);
      setMaxWarnings(max);

      if ((res.ok && res.data.autoSubmitted) || count > max) {
        violationSubmitted.current = true;
        autoSubmitted.current = true;
        setSubmitMode("violations");
        setWarningModal(null);
        await submit();
        return;
      }

      setWarningModal({
        count,
        max,
        reason,
        needsFullscreen: needsDesktopFullscreen() && !document.fullscreenElement,
      });
    },
    [phase, flush, submit],
  );

  useEffect(() => {
    warningOpenRef.current = Boolean(warningModal);
  }, [warningModal]);

  useEffect(() => {
    reportViolationRef.current = (type, reason) => {
      void reportViolation(type, reason);
    };
  }, [reportViolation]);

  useEffect(() => {
    if (phase !== "running" || !guardEnabled) return;
    const onVis = () => {
      if (document.visibilityState === "hidden") {
        void reportViolation("TAB_HIDDEN", "You switched away from the exam tab.");
      } else if (attemptRef.current && pendingEvents.current.length < 50) {
        pendingEvents.current.push("TAB_VISIBLE");
      }
    };
    const onBlur = () => {
      if (document.visibilityState !== "hidden") {
        void reportViolation("WINDOW_BLUR", "The exam window lost focus.");
      }
    };
    const onFullscreenChange = () => {
      if (needsDesktopFullscreen() && !document.fullscreenElement) {
        void reportViolation("FULLSCREEN_EXIT", "You exited fullscreen mode.");
      }
    };
    const t = setInterval(() => void flushEvents(), EVENTS_FLUSH_MS);
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("blur", onBlur);
    document.addEventListener("fullscreenchange", onFullscreenChange);
    return () => {
      clearInterval(t);
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("blur", onBlur);
      document.removeEventListener("fullscreenchange", onFullscreenChange);
    };
  }, [phase, guardEnabled, flushEvents, reportViolation]);

  // Leaving the active test (closing tab, pressing Back, or navigating away) counts once as a tab-switch violation.
  useEffect(() => {
    if (phase !== "running") return;
    const recordExitViolation = () => {
      if (!attemptRef.current || submitting.current || autoSubmitted.current || violationSubmitted.current || exitViolationSent.current) {
        return;
      }
      exitViolationSent.current = true;
      void flush(true, true);
      void flushEvents(true);
      if (guardEnabledRef.current) {
        try {
          localStorage.setItem(`${EXIT_COUNTED_PREFIX}${attemptRef.current}`, String(Date.now()));
        } catch {}
        // Skip adding another strike if the student already triggered an un-dismissed warning/fullscreen exit just now.
        if (!warningOpenRef.current && Date.now() - lastViolationAt.current >= VIOLATION_COOLDOWN_MS) {
          void api("POST", `/api/student/attempts/${attemptRef.current}/events`, { type: "TAB_HIDDEN" }, { keepalive: true });
        }
      }
      invalidateApiCache("/api/student/");
    };
    window.addEventListener("pagehide", recordExitViolation);
    return () => {
      window.removeEventListener("pagehide", recordExitViolation);
      recordExitViolation();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase]);

  function choose(qid: string, idx: number | null) {
    setAnswers((a) => ({ ...a, [qid]: idx }));
    pending.current.set(qid, idx);
    writePendingAnswers(attemptRef.current, pending.current);
    setSave("unsaved");
    // Save soon after the student pauses clicking, without sending a DB write per click.
    window.clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(() => void flush(), AUTOSAVE_DEBOUNCE_MS);
  }

  const answered = useMemo(() => questions.filter((q) => answers[q.id] !== null && answers[q.id] !== undefined).length, [questions, answers]);
  const q = questions[current];

  // ---------------- screens ----------------
  if (phase === "loading" || phase === "starting") return <Centered><Spinner label={phase === "starting" ? "Preparing your test..." : "Loading..."} /></Centered>;

  if (phase === "blocked") {
    return (
      <Centered>
        <div className="w-full max-w-md space-y-4 rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-sm">
          <ErrorText message={error || "This test is not available."} />
          <Link href="/dashboard" className="inline-block text-sm font-medium text-brand-600 hover:underline">Back to my tests</Link>
        </div>
      </Centered>
    );
  }

  if (phase === "intro" && info) {
    const introLeftMs = effectiveTestMs(info, introNowMs);
    return (
      <Centered>
        <div className="w-full max-w-lg rounded-3xl border border-orange-100 bg-surface/95 p-6 shadow-[0_30px_80px_-30px_rgba(234,88,12,0.45)] backdrop-blur sm:p-8">
          <Logo />
          <h1 className="mt-6 text-2xl font-semibold tracking-tight">{info.title}</h1>
          <dl className="mt-5 grid grid-cols-1 gap-3 text-sm min-[420px]:grid-cols-3">
            <SpringIn delay={0.04} className="rounded-xl bg-gradient-to-br from-brand-50 to-white p-3 ring-1 ring-brand-100"><dt className="text-slate-500">Duration</dt><dd className="mt-0.5 font-mono text-lg font-bold">{info.durationMin} min</dd></SpringIn>
            <SpringIn delay={0.08} className="rounded-xl bg-gradient-to-br from-amber-50 to-white p-3 ring-1 ring-amber-100"><dt className="text-slate-500">Questions</dt><dd className="mt-0.5 font-mono text-lg font-bold">{info.questionCount}</dd></SpringIn>
            <SpringIn delay={0.12} className={`rounded-xl bg-gradient-to-br p-3 ring-1 ${info.state === "in_progress" ? "from-amber-50 to-white ring-amber-200" : "from-slate-50 to-white ring-slate-200"}`}>
              <dt className={info.state === "in_progress" ? "text-amber-700" : "text-slate-500"}>{info.state === "in_progress" ? "Time left" : "Timer"}</dt>
              <dd className={`mt-0.5 font-mono text-lg font-bold tabular-nums ${info.state === "in_progress" ? "text-amber-900" : "text-slate-900"}`}>{fmt(introLeftMs)}</dd>
            </SpringIn>
          </dl>
          <h2 className="mt-6 text-sm font-semibold">Before you begin</h2>
          <ul className="mt-2 list-disc space-y-1.5 pl-5 text-sm text-slate-600">
            <li>You can attempt this test <strong>only once</strong>. The timer starts as soon as you press Start.</li>
            {guardEnabled && (
              <>
                <li>Close all other tabs of this site before starting. Opening extra tabs during the exam is not allowed.</li>
                {desktopFullscreen && <li>On desktop, <strong>fullscreen mode is required</strong> to start and complete the test.</li>}
                <li>Do not switch tabs or leave the exam window: you get <strong>{maxWarnings} warnings</strong>; on the <strong>{maxWarnings + 1}th violation</strong>, your answers will autosave and submit automatically.</li>
              </>
            )}
            <li>Your answers save automatically. The test also submits automatically when time runs out.</li>
            {info.endAt && <li>This test closes at {new Date(info.endAt).toLocaleString()}; your time is capped by that.</li>}
          </ul>

          {guardEnabled && extraTabs > 0 && (
            <div role="alert" className="mt-4 rounded-xl border border-amber-300 bg-amber-50 p-3.5 text-sm text-amber-950">
              <p className="flex items-center gap-2 font-semibold">
                <ShieldAlert className="h-4 w-4 shrink-0 text-amber-600" />
                {extraTabs} extra platform tab{extraTabs === 1 ? " is" : "s are"} still open
              </p>
              <p className="mt-1 text-xs text-amber-900/90">Close every other tab of this platform to unlock Start test.</p>
              <Button small className="mt-2.5" onClick={requestCloseOtherTabs}>
                Close other tabs
              </Button>
            </div>
          )}

          {guardNotice && (
            <div className="mt-4">
              <ErrorText message={guardNotice} />
            </div>
          )}

          <div className="mt-6 flex flex-wrap gap-3">
            <Button variant="primary" className="flex-1" disabled={guardEnabled && extraTabs > 0} onClick={() => void enterFullscreenAndStart()}>
              {guardEnabled && desktopFullscreen && <Maximize2 className="h-4 w-4" />}
              {info.state === "in_progress"
                ? guardEnabled && desktopFullscreen
                  ? "Resume in fullscreen"
                  : "Continue test"
                : guardEnabled && desktopFullscreen
                  ? "Enter fullscreen & start"
                  : "Start test"}
            </Button>
            <Link href="/dashboard" className="inline-flex h-10 items-center rounded-lg border border-slate-300 px-4 text-sm font-medium hover:bg-slate-50">Not now</Link>
          </div>
        </div>
      </Centered>
    );
  }

  if (!q) return <Centered><Spinner /></Centered>;

  const low = remaining <= 5 * 60_000;
  const warn = remaining <= 15 * 60_000;
  const unanswered = questions.length - answered;

  return (
    <div className="min-h-dvh overflow-x-clip bg-app">
      <header className="sticky top-0 z-20 border-b border-slate-200 bg-surface/95 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-2 px-3 sm:gap-3 sm:px-4">
          <p className="min-w-0 flex-1 truncate text-sm font-semibold">{info?.title}</p>
          <div className="flex shrink-0 items-center gap-1.5 sm:gap-3">
            {guardEnabled && warnings > 0 && (
              <span className="inline-flex items-center gap-1 rounded-lg bg-amber-100 px-2 py-1 font-mono text-xs font-semibold text-amber-900" title="Tab-switch warnings used">
                <ShieldAlert className="h-3.5 w-3.5 text-amber-600" /> {warnings}/{maxWarnings}
              </span>
            )}
            <SaveBadge state={save} />
            <div
              role="timer"
              aria-live="off"
              className={`flex items-center gap-1 rounded-lg px-2 py-1 font-mono text-xs font-semibold transition-colors sm:gap-1.5 sm:px-3 sm:py-1.5 sm:text-sm ${low ? "timer-low bg-red-100 text-red-700" : warn ? "bg-amber-100 text-amber-800" : "bg-slate-100"}`}
            >
              <Clock className="h-3.5 w-3.5 sm:h-4 sm:w-4" /> {fmt(remaining)}
            </div>
          </div>
        </div>
        <div className="h-1 bg-orange-100"><div className="h-full rounded-r-full bg-gradient-to-r from-brand-600 to-amber-400 shadow-[0_0_10px_rgba(249,115,22,0.65)] transition-all duration-500 ease-out" style={{ width: `${(answered / questions.length) * 100}%` }} /></div>
      </header>

      <AnimatePresence>
        {warn && (
          <motion.div
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10, pointerEvents: "none" }}
            transition={SPRING_UI}
            role="status"
            className={`px-4 py-2 text-center text-sm font-medium ${low ? "bg-red-600 text-white" : "bg-amber-400 text-amber-950"}`}
          >
            <AlertTriangle className="mr-1.5 inline h-4 w-4" />
            {low ? "Less than 5 minutes left. The test will submit automatically at zero." : "Less than 15 minutes left."}
          </motion.div>
        )}
      </AnimatePresence>

      <div className="mx-auto grid max-w-6xl gap-5 px-3 py-4 sm:gap-6 sm:px-4 sm:py-6 lg:grid-cols-[1fr_300px]">
        <main className="min-w-0">
          <motion.div
            key={q.id}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={SPRING_SOFT}
            className="rounded-2xl border border-orange-200/70 bg-surface p-4 shadow-[0_6px_30px_-12px_rgba(234,88,12,0.2)] sm:p-7"
          >
            <div className="flex items-center justify-between text-sm text-slate-500">
              <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-brand-600">Question {current + 1} of {questions.length}</span>
              <span>{q.marks} mark{q.marks > 1 ? "s" : ""}</span>
            </div>
            <p className="mt-3 whitespace-pre-wrap break-words text-base font-medium leading-relaxed sm:text-lg">{q.text}</p>
            <div role="radiogroup" aria-label="Options" className="mt-5 space-y-2.5">
              {q.options.map((o, i) => {
                const on = answers[q.id] === i;
                return (
                  <button
                    key={i}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    onClick={() => choose(q.id, i)}
                    className={`press flex w-full items-start gap-3 rounded-xl border px-3.5 py-2.5 text-left text-sm transition-all duration-200 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand-200 sm:px-4 sm:py-3 ${on ? "border-brand-600 bg-gradient-to-r from-brand-50 to-amber-50/70 shadow-[0_6px_20px_-10px_rgba(234,88,12,0.55)]" : "border-slate-300 hover:-translate-y-px hover:border-brand-300 hover:bg-orange-50/50"}`}
                  >
                    <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold transition-colors ${on ? "bg-gradient-to-br from-brand-600 to-amber-500 text-white" : "bg-orange-50 text-slate-600"}`}>{on ? <Check className="h-3.5 w-3.5" /> : LETTERS[i]}</span>
                    <span className="min-w-0 break-words pt-0.5">{o}</span>
                  </button>
                );
              })}
            </div>
            <div className="mt-5 flex flex-wrap items-center gap-2">
              {answers[q.id] !== null && answers[q.id] !== undefined && <Button small variant="ghost" onClick={() => choose(q.id, null)}>Clear answer</Button>}
              <Button small variant="ghost" onClick={() => setMarked((m) => { const n = new Set(m); if (n.has(q.id)) n.delete(q.id); else n.add(q.id); return n; })}>
                <Bookmark className={`h-3.5 w-3.5 ${marked.has(q.id) ? "fill-amber-400 text-amber-500" : ""}`} /> {marked.has(q.id) ? "Unmark review" : "Mark for review"}
              </Button>
            </div>
          </motion.div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
            <Button disabled={current === 0} onClick={() => setCurrent((c) => c - 1)}><ChevronLeft className="h-4 w-4" /> Previous</Button>
            {current < questions.length - 1 ? (
              <Button variant="primary" onClick={() => setCurrent((c) => c + 1)}>Next <ChevronRight className="h-4 w-4" /></Button>
            ) : (
              <Button variant="primary" onClick={() => setConfirming(true)}><Send className="h-4 w-4" /> Review and submit</Button>
            )}
          </div>
        </main>

        <aside className="space-y-4 lg:sticky lg:top-24 lg:self-start">
          <div className={`rounded-2xl border p-4 shadow-sm ${
            countdownTone(remaining) === "critical"
              ? "border-red-200 bg-red-50/90 text-red-900"
              : countdownTone(remaining) === "warning"
                ? "border-amber-200 bg-amber-50/90 text-amber-950"
                : "border-slate-200/80 bg-white text-slate-900"
          }`}>
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold uppercase tracking-wider opacity-75">Time remaining</span>
              <Clock className="h-4 w-4 opacity-75" />
            </div>
            <p className="mt-1 font-mono text-2xl font-bold tabular-nums">{fmt(remaining)}</p>
          </div>
          <div className="rounded-2xl border border-orange-200/70 bg-surface p-4 shadow-[0_6px_30px_-12px_rgba(234,88,12,0.2)]">
            <p className="text-sm font-semibold">Question palette</p>
            <div className="mt-3 grid grid-cols-5 gap-2 sm:grid-cols-8 lg:grid-cols-5">
              {questions.map((x, i) => {
                const done = answers[x.id] !== null && answers[x.id] !== undefined;
                return (
                  <button
                    key={x.id}
                    onClick={() => setCurrent(i)}
                    aria-label={`Question ${i + 1}${done ? ", answered" : ""}${marked.has(x.id) ? ", marked for review" : ""}`}
                    aria-current={i === current}
                    className={`press relative h-9 rounded-lg text-sm font-medium transition-all duration-200 hover:scale-110 ${done ? "bg-gradient-to-br from-brand-600 to-amber-500 text-white shadow-sm" : "bg-orange-50 text-slate-700 hover:bg-orange-100"} ${i === current ? "scale-105 ring-2 ring-brand-500 ring-offset-2 ring-offset-surface" : ""}`}
                  >
                    {i + 1}
                    <AnimatePresence>
                      {marked.has(x.id) && (
                        <motion.span
                          initial={{ scale: 0 }}
                          animate={{ scale: 1 }}
                          exit={{ scale: 0, pointerEvents: "none" }}
                          transition={SPRING_UI}
                          className="absolute -right-1 -top-1 h-2.5 w-2.5 rounded-full bg-amber-400"
                        />
                      )}
                    </AnimatePresence>
                  </button>
                );
              })}
            </div>
            <div className="mt-4 space-y-1 text-xs text-slate-500">
              <p><span className="mr-1.5 inline-block h-2.5 w-2.5 rounded bg-brand-600" />Answered ({answered})</p>
              <p><span className="mr-1.5 inline-block h-2.5 w-2.5 rounded bg-slate-300" />Not answered ({unanswered})</p>
              <p><span className="mr-1.5 inline-block h-2.5 w-2.5 rounded-full bg-amber-400" />Marked for review ({marked.size})</p>
            </div>
            <Button variant="primary" className="mt-4 w-full" onClick={() => setConfirming(true)}>Submit test</Button>
          </div>
        </aside>
      </div>

      <Modal open={confirming || phase === "submitting"} onClose={() => { setConfirming(false); setSubmitError(""); }} dismissible={phase !== "submitting"} label="Submit test">
        <h2 className="text-lg font-semibold">
          {submitMode === "violations"
            ? "Warning limit exceeded — autosaving & submitting..."
            : submitMode === "expired"
              ? "Time is up, submitting..."
              : "Submit your test?"}
        </h2>
        <ul className="mt-3 space-y-1 text-sm text-slate-600">
          <li className="flex items-center gap-2"><CheckCircle2 className="h-4 w-4 text-emerald-600" /> {answered} answered</li>
          <li className={`flex items-center gap-2 ${unanswered ? "font-medium text-amber-700" : ""}`}><AlertTriangle className="h-4 w-4" /> {unanswered} not answered</li>
          {marked.size > 0 && <li className="flex items-center gap-2"><Bookmark className="h-4 w-4 text-amber-500" /> {marked.size} marked for review</li>}
        </ul>
        <p className="mt-3 text-sm text-slate-500">You cannot change your answers after submitting.</p>
        <div className="mt-3"><ErrorText message={submitError} /></div>
        <div className="mt-5 flex flex-col-reverse gap-2.5 sm:flex-row sm:gap-3">
          <Button variant="primary" className="w-full sm:flex-1" busy={phase === "submitting"} onClick={() => void submit()}>Yes, submit</Button>
          <Button data-autofocus disabled={phase === "submitting"} className={`w-full sm:w-auto ${phase === "submitting" ? "hidden" : ""}`} onClick={() => { setConfirming(false); setSubmitError(""); }}>Go back</Button>
        </div>
      </Modal>

      <Modal
        open={guardEnabled && Boolean(warningModal) && phase === "running"}
        onClose={() => {}}
        dismissible={false}
        label="Exam focus warning"
      >
        {warningModal && (
          <div className="space-y-4">
            <div className="flex items-center gap-3 text-amber-700">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-100">
                <ShieldAlert className="h-5 w-5 text-amber-600" />
              </span>
              <div>
                <p className="font-mono text-xs font-semibold uppercase tracking-wider text-amber-600">
                  Warning {warningModal.count} of {warningModal.max}
                </p>
                <h2 className="text-lg font-semibold text-slate-900">Stay inside the test</h2>
              </div>
            </div>
            <p className="text-sm text-slate-600">{warningModal.reason}</p>
            <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs font-medium text-amber-900">
              {warningModal.count >= warningModal.max
                ? `Final warning (${warningModal.count}/${warningModal.max}). Next time you leave or switch tabs, your test will automatically save and submit.`
                : `Your answers are saved. After ${warningModal.max} warnings, the ${warningModal.max + 1}th violation will autosave and submit your test.`}
            </p>
            <Button
              data-autofocus
              variant="primary"
              className="w-full"
              onClick={async () => {
                if (needsDesktopFullscreen() && !document.fullscreenElement) {
                  try {
                    await document.documentElement.requestFullscreen();
                  } catch {
                    return;
                  }
                }
                lastViolationAt.current = Date.now();
                warningOpenRef.current = false;
                setWarningModal(null);
              }}
            >
              {warningModal.needsFullscreen ? "Re-enter fullscreen & continue" : "Return to test"}
            </Button>
          </div>
        )}
      </Modal>
    </div>
  );
}

function Centered({ children }: { children: React.ReactNode }) {
  return <div className="flex min-h-dvh items-center justify-center bg-app p-4"><SpringIn className="w-full flex justify-center">{children}</SpringIn></div>;
}

function SaveBadge({ state }: { state: SaveState }) {
  if (state === "signedout") return <span className="flex items-center gap-1 text-xs font-medium text-red-600"><CloudOff className="h-3.5 w-3.5" /> Signed out. <a href="/login" target="_blank" rel="noreferrer" className="underline">Sign in again</a></span>;
  if (state === "saving") return <span className="hidden items-center gap-1 text-xs text-slate-500 sm:flex"><Loader2 className="h-3.5 w-3.5 animate-spin" /> Saving</span>;
  if (state === "offline") return <span className="flex items-center gap-1 text-xs font-medium text-red-600"><CloudOff className="h-3.5 w-3.5" /> Offline, will retry</span>;
  if (state === "unsaved") return <span className="hidden text-xs text-slate-500 sm:block">Unsaved changes</span>;
  return <span className="hidden items-center gap-1 text-xs text-emerald-600 sm:flex"><CheckCircle2 className="h-3.5 w-3.5" /> Saved</span>;
}
