// Combined 1,000-VU load test: student self-signup + login + exam start + autosave + deadline submit burst.
// Make sure the target test has "Assign to all students" enabled (assignAll = true) before running.
//
// Usage:
//   k6 run -e BASE_URL=http://127.0.0.1:4000 -e TEST_ID=<testId> -e VUS=1000 -e PER_VU_IP=1 scripts/loadtest/k6-signup-exam.js
import http from "k6/http";
import { check, sleep } from "k6";
import { Rate } from "k6/metrics";

const BASE = __ENV.BASE_URL;
const TEST_ID = __ENV.TEST_ID;
const VUS = Number(__ENV.VUS || 1000);
const RAMP_SEC = Number(__ENV.RAMP_SEC || 30);
const HOLD_SEC = Number(__ENV.HOLD_SEC || 60);
const RUN_ID = __ENV.RUN_ID || String(Date.now());

if (!BASE || !TEST_ID) throw new Error("Set BASE_URL and TEST_ID (-e BASE_URL=... -e TEST_ID=...)");

const completed = new Rate("exam_completed");
const intact = new Rate("answers_intact");

export const options = {
  scenarios: {
    signup_and_exam: {
      executor: "per-vu-iterations",
      vus: VUS,
      iterations: 1,
      maxDuration: `${RAMP_SEC + HOLD_SEC + 600}s`,
    },
  },
  thresholds: {
    http_req_failed: [{ threshold: "rate<0.01", abortOnFail: true, delayAbortEval: "30s" }],
    "http_req_duration{name:signup}": ["p(95)<2000"],
    "http_req_duration{name:login}": ["p(95)<2000"],
    "http_req_duration{name:start}": ["p(95)<2500"],
    "http_req_duration{name:autosave}": ["p(95)<500"],
    "http_req_duration{name:submit}": ["p(95)<3000"],
    exam_completed: ["rate>0.99"],
    answers_intact: ["rate==1"],
  },
};

const pad = (n) => String(n).padStart(4, "0");

export function setup() {
  return { submitAt: Date.now() + (RAMP_SEC + HOLD_SEC) * 1000 };
}

export default function (data) {
  const n = __VU;
  const headers = { "Content-Type": "application/json", "x-requested-with": "fetch", Origin: BASE };
  if (__ENV.PER_VU_IP) headers["X-Forwarded-For"] = `10.${(n >> 8) & 255}.${n & 255}.${(n % 200) + 1}`;

  sleep(Math.random() * RAMP_SEC);

  const email = `signup_${RUN_ID}_${pad(n)}@example.test`;
  const rollNo = `SU${RUN_ID.slice(-4)}${pad(n)}`;

  const signup = http.post(
    `${BASE}/api/auth/student/signup`,
    JSON.stringify({ name: `Student ${pad(n)}`, email, rollNo, dob: "2005-01-15", batch: "CSE-A" }),
    { headers, tags: { name: "signup" } },
  );
  if (!check(signup, { "signup 201": (r) => r.status === 201 })) return void completed.add(false);

  // Verify sign-in right after signup under concurrent load using rollNo + DOB.
  if (__ENV.VERIFY_LOGIN !== "0") {
    const login = http.post(
      `${BASE}/api/auth/student/login`,
      JSON.stringify({ rollNo, dob: "2005-01-15" }),
      { headers, tags: { name: "login" } },
    );
    if (!check(login, { "login 200": (r) => r.status === 200 })) return void completed.add(false);
  }

  const list = http.get(`${BASE}/api/student/tests`, { tags: { name: "list" } });
  check(list, { "list 200": (r) => r.status === 200 });

  const start = http.post(`${BASE}/api/student/tests/${TEST_ID}/start`, null, { headers, tags: { name: "start" } });
  if (!check(start, { "start 200": (r) => r.status === 200 })) return void completed.add(false);
  const { attemptId, questions } = start.json();

  const saved = {};
  let q = 0;
  while (Date.now() < data.submitAt - 20_000) {
    const question = questions[q % questions.length];
    const selectedOption = (n + (q % questions.length)) % question.options.length;
    q++;
    const save = http.put(
      `${BASE}/api/student/attempts/${attemptId}/answers`,
      JSON.stringify({ answers: [{ questionId: question.id, selectedOption }] }),
      { headers, tags: { name: "autosave" } },
    );
    if (check(save, { "autosave 200": (r) => r.status === 200 })) saved[question.id] = selectedOption;
    sleep(10);
  }

  sleep(Math.random() * Math.max(0, (data.submitAt - Date.now()) / 1000 - 5));
  const resume = http.post(
    `${BASE}/api/student/tests/${TEST_ID}/start`,
    JSON.stringify({ resumeCounted: true }),
    { headers, tags: { name: "resume" } },
  );
  const answers = resume.status === 200 ? resume.json("answers") : null;
  intact.add(!!answers && Object.keys(saved).every((id) => answers[id] === saved[id]));

  const wait = (data.submitAt - Date.now()) / 1000;
  if (wait > 0) sleep(wait);
  const submit = http.post(`${BASE}/api/student/attempts/${attemptId}/submit`, JSON.stringify({}), { headers, tags: { name: "submit" } });
  completed.add(check(submit, { "submit ok": (r) => r.status === 200 }));
}
