# Aptitude Test Platform: Project Plan and Status

Updated 2026-11-26 after checking the code.

## 1. Goal
A web platform where **1000 students can take a test at the same time**. Students sign in, take a timed test and see results. Admins upload question papers, publish and assign tests, view results and post announcements.

**Current position:** the main features are built and the app is live on Vercel. It is **not yet ready for a 1000-student exam**: the Next.js security update, the Railway setup and the 1000-student load test are open. Today's code fixes are committed (`cdc1bf0`) and on GitHub `main`. GitHub checks passed and Vercel reported a successful deployment. **The live app has not been tested since**, including the visitor IP check.

## 2. Decisions
| Topic | Decision |
|---|---|
| Type of app | One Next.js app: screens and backend on one web address |
| Student sign-in | Email + date of birth, or email + roll number. The admin adds students; nobody self-registers |
| Admin sign-in | Email + phone number. **The phone number acts as the password.** No email code (see B16) |
| Questions | Multiple choice, one correct answer. A test cannot be published until every question has an answer key |
| Marking | 1 mark per question by default. Negative marking is 0 by default (see B19 before using it) |
| Results | Shown after submit unless the admin holds them. Correct answers are hidden unless the admin enables them |
| Timer | Set and enforced by the server. One attempt per student, resumed after refresh or disconnect |
| Approach | Finish the existing code; no rebuild |

## 3. Tools (one per job)
| Job | Tool |
|---|---|
| Screens and backend | Next.js (App Router), React, TypeScript |
| Styling | Tailwind CSS |
| Input checking | Zod |
| Database access | Prisma |
| Database | Neon PostgreSQL |
| Hosting (target) | Railway Pro, built from the `Dockerfile` |
| Uploaded files | Cloudflare R2 |
| Login bot check | Cloudflare Turnstile |
| Reading documents | mammoth (DOCX), pdfjs-dist (PDF), exceljs (XLSX), built-in parser (CSV/text) |
| Code and checks | GitHub, GitHub Actions, Dependabot |
| Tests | Vitest (unit), k6 (load) |

Gemini is an optional reader for scanned files and stays off for this launch.

## 4. Design
```
Students / Admins (browser)
        | HTTPS
        v
Railway: 3 copies of the Next.js app (screens + /api)
        |                         |
        v                         v
Neon PostgreSQL            Cloudflare R2 (documents)

Turnstile: sign-in check.   Railway cron service: cleanup.
```
- **Sessions:** stored in the database and sent in secure cookies. The page guard (middleware) only checks that a cookie exists; **every API checks the session and role itself**.
- **Start:** creates one attempt per student and test, with a server deadline capped at the test's closing time. Correct answers are never sent.
- **Autosave:** about every 10 seconds, and soon after a change. One database statement per request.
- **Submit:** locks the attempt, scores it on the server, and is safe to repeat.
- **Expired attempts:** closed on the student's next request, or by the cleanup job.
- **Memory caches:** each app copy has its own. A student logout can take 30 seconds to reach other copies; autosave limits are counted per copy.
- **Maintenance mode:** blocks new test starts; running tests continue.

## 5. Features
| Admin | Student |
|---|---|
| Add, edit, delete and CSV-import students; batches | Dashboard of assigned tests |
| Upload documents; edit questions; add answer keys in bulk | Test screen with timer, question palette, mark for review, autosave |
| Create, publish and assign tests | Submit and automatic submit |
| Ranked results, analytics, CSV export | Result and past results |
| Reset an attempt; hold and release results | Profile and help |
| Announcements, release notes, maintenance notices | Announcements and "What's new" |
| Audit records of important actions (no viewer screen yet) | |

**Pages:** `/`, `/login`, `/dashboard`, `/test/[id]`, `/result/[id]`, `/results`, `/profile`, `/announcements`, `/help`; admin: `/admin/login`, `/admin`, `/admin/students`, `/admin/documents`, `/admin/tests`, `/admin/tests/[id]`, `/admin/tests/[id]/results`, `/admin/announcements`.

**Document upload:** PDF, DOCX, XLSX, TXT, CSV, PNG or JPG up to 4 MB, checked by file content. Files with macros or executables are rejected, and compressed files have size and entry limits. The built-in question parser runs first. Images and scans need Gemini. The admin reviews questions before publishing.

## 6. Data (`prisma/schema.prisma`)
| Area | Tables |
|---|---|
| People and sign-in | `admins`, `students` (date of birth stored as a keyed hash), `sessions`, `rate_limits`, `otp_codes` (unused) |
| Tests | `documents`, `tests`, `questions`, `test_assignments` |
| Exam | `attempts` (one per student per test), `answers`, `attempt_events` |
| Other | `announcements`, `announcement_dismissals`, `audit_log` |

Three migrations exist, including the one that adds indexes for scale. The database timezone must be UTC.

## 7. API (`src/app/api`)
| Group | Routes |
|---|---|
| Sign-in | `POST auth/student/login`, `POST auth/admin/login`, `POST auth/logout`, `GET auth/me` |
| Student | `GET student/tests`, `POST student/tests/[id]/start`, `PUT student/attempts/[id]/answers`, `POST .../submit`, `GET .../result`, `POST .../events`, `GET student/results` |
| Admin: students | `GET, POST admin/students`; `PATCH, DELETE admin/students/[id]`; `POST admin/students/import`; `GET admin/batches` |
| Admin: documents and questions | `GET, POST admin/documents`; `GET admin/documents/[id]`; `POST admin/questions`; `PATCH, DELETE admin/questions/[id]` |
| Admin: tests | `GET, POST admin/tests`; `GET, PATCH admin/tests/[id]`; under `[id]`: `questions`, `answer-key`, `publish`, `assign`, `release`, `results`, `analytics`, `export` |
| Admin: attempts | `GET admin/attempts/[id]`; `POST admin/attempts/[id]/reset` |
| Announcements | `GET announcements`; `POST announcements/[id]/dismiss`; admin `GET, POST admin/announcements`, `PATCH, DELETE admin/announcements/[id]` |
| System | `GET health`, `GET time`, `GET cron/cleanup` (needs `CRON_SECRET`) |

## 8. Security
| Control | Status |
|---|---|
| Server-side sessions in `HttpOnly`, `SameSite=Strict` cookies (`Secure` in production); new sign-in revokes older ones | In code |
| Student sessions: 4 h idle, 6 h maximum. Admin: 2 h idle, 8 h maximum | In code |
| Turnstile on sign-in (rejected in production if not configured) | In code |
| Student limits: 5 per email per 15 minutes, plus a per-IP limit (default 3000) | In code |
| Admin limits: 10 per IP per 15 minutes; 5 per email per 10 minutes | In code |
| Trusted proxy header for visitor IP | In code; **must be checked on the live Vercel app, and on Railway** |
| Role and ownership checks; same response for missing and other students' attempts | In code |
| Same-origin check and custom header on changes; input validation | In code |
| Nonce-based content security policy and security headers; no raw HTML rendering found | In code (inline style attributes still allowed, D11) |
| CSV export formula protection | In code (leading-space case open, B20) |
| Next.js known vulnerabilities | **Open, critical (P3)** |
| Consent notice, data retention and deletion process, encrypted backups | Open |

These are code checks, not a full security audit.

## 9. Required changes and status
**Done** = in the code. **Partly** = some remains. **Open** = not done. **Setup** = done in a hosting dashboard; not done or not checked. **Priority:** P0 = before a 1000-student exam, P1 = should fix, P2 = later.

### A. Backend and database
| # | Pri | Change | Status | What remains / note |
|---|---|---|---|---|
| B1 | P1 | Login limits for a shared campus IP | Partly | Default raised to 3000. Successful sign-ins still count and share one database row: watch in the load test |
| B2 | P0 | Faster final scoring and longer transaction timeout | Done | Two grouped updates, 20 s timeout |
| B3 | P0 | Result view must not lock or rewrite | Done | Reads only |
| B4 | P0 | Safe autosave | Partly | Late-save guard added. No answer ordering guard; **simultaneous save and submit is not tested** (T1) |
| B5 | P0 | Database indexes | Done | Migration `20261123000000_scale_indexes` |
| B6 | P0 | Database connection pool settings | Setup | Start with pooled URL, `connection_limit=10`; confirm by load test |
| B7 | P1 | Do not reveal answers while others can still take the test | Open | With "show answers" on, early finishers see them |
| B8 | P1 | Block resetting an attempt in progress | Open | |
| B9 | P1 | Bad `Origin` header should return 403 | Open | `Origin: null` can cause a 500 |
| B10 | P0 | Visitor IP cannot be faked | Done | `CLIENT_IP_HEADER`, default `x-real-ip`; check on live Vercel and on Railway |
| B11 | P1 | Cache maintenance and announcements | Partly | Maintenance cached 5 s; announcements not cached |
| B12 | P1 | Reliable cleanup | Partly | One failure no longer stops it. Still one at a time; needs frequent scheduling around exams |
| B13 | P1 | Check all settings at startup | Open | |
| B14 | P1 | Better health check | Partly | 3 s database timeout. No storage or settings check |
| B15 | P2 | Stop attackers locking students out; limit key length | Open | |
| B16 | P1 | Strengthen admin sign-in | Open | Phone-as-password is weak. An email code is not built; `otp_codes` is unused |
| B17 | P2 | Keep document reading from slowing the app | Partly | Gemini has a 60 s timeout; reading still runs in the app. Avoid uploads during exams |
| B18 | P2 | Faster admin results and analytics | Partly | Counts are grouped. No paging; tab-switch grouping is still inefficient |
| B19 | P2 | Decimal scores and one clock | Open | Scores are rounded; fix before using negative marking |
| B20 | P2 | Close tests, shuffle questions, audit retention, CSV space case | Open | |

### B. Screens and accessibility
| # | Pri | Change | Status | What remains / note |
|---|---|---|---|---|
| D1 | P0 | Automatic submit retries until it succeeds | Done | |
| D2 | P0 | Start retries and spread of start requests | Partly | Automatic retry and 0 to 3 s delay done. No Retry button; the test screen still fetches the test list |
| D3 | P0 | Reliable autosave in the browser | Done | Backoff, signed-out message, saves when hidden, closed or back online |
| D4 | P1 | Accurate, efficient timer | Partly | Re-syncs on save. No network-delay correction; whole screen updates every 500 ms |
| D5 | P1 | No double submit; clear time-up message | Done | |
| D6 | P1 | Keep review marks and current question after refresh | Open | |
| D7 | P1 | Better phone layout | Open | Palette is below the question; some save states are hidden |
| D8 | P1 | Accessibility | Partly | Some focus styles and keyboard support. Contrast and answer keyboard shortcuts need work; no full audit |
| D9 | P1 | Error, loading and not-found pages | Open | None exist |
| D10 | P1 | Show maintenance before Start | Partly | Banner is in the student layout; the test start screen does not show it |
| D11 | P2 | Remove inline style attributes; report policy violations | Open | |
| D12 | P2 | Lighter screens on low-end devices | Open | Not measured |
| D13 | P2 | Search and mobile basics, images or maths in questions, audit viewer, consent | Open | |

### C. Deployment and operations
| # | Pri | Change | Status | What remains / note |
|---|---|---|---|---|
| P3 | **P0** | **Upgrade Next.js to 15.5.29 or later** | **Open** | 14.2.35 has critical advisories with no 14.x fix. Whether each can be exploited here is not determined |
| P4 | P1 | Same supported Node version everywhere | Partly | Docker and CI use 22, and CI passed. No `engines` or `.nvmrc`; local checks ran on 24; Vercel's Node version not checked |
| P5 | P0 | 1000-user load test script | Done | Predictable answers and data checks added. **Not yet run with k6** |
| P6 | P0 | 3 app copies on Railway | Setup | Enter settings in the dashboard; do not rely on `railway.json`, which Railway has deprecated |
| P7 | P1 | Safe release process | Partly | CI runs checks. Releases are not blocked by it here; migrations are manual |
| P8 | P0 | Backups and a tested restore | Open | The existing script covers only the Docker server setup |
| P9 | P0 | Monitoring and alerts | Setup | Uptime alert and log watching |
| P10 | P1 | Reject placeholder secrets | Open | |
| P11 | P0 | Neon region, paid compute, scale-to-zero off for exams | Setup | |
| P12 | P2 | Correct outdated setup instructions | Done | Admin sign-in instructions corrected |

Items P1, P2 and D14 from the earlier list applied only to Vercel hosting settings and were removed.

### D. Testing
| # | Pri | Change | Status |
|---|---|---|---|
| T1 | P0 | Database tests: double submit, simultaneous save and submit, one attempt, rate limits, session revoke | Open |
| T2 | P1 | API tests: permissions, other students' data, origin checks, expiry, cleanup access | Open |
| T3 | P1 | Browser tests from upload to correct score | Open |
| T4 | P2 | Database change check and coverage in CI | Open |

## 10. What was verified on 2026-11-26
- Lint, type check, **58 unit tests** and build passed (Windows, Node 24).
- Local run with a temporary database and a stand-in script: **100 of 100** students submitted, 800 saved answers and all scores correct, no failed requests. A deliberately changed answer was detected.
- Cleanup closed two abandoned attempts; the cleanup route refused a request without the secret; a faked Cloudflare IP header was ignored.
- Slowest 5% of logins took about 3.3 s with all 100 arriving together (target under 2 s). One computer and one app copy, so this does not predict Railway.
- GitHub: the `CI` run for commit `cdc1bf0` passed, and the commit shows a successful Vercel deployment.
- **Not verified:** the live app after that deployment, real k6 run, Docker build, Railway, 1000 users.

## 11. Remaining work, in order
0. **Now, on the live app:** check that student and admin sign-in work. Send one sign-in with a false `x-real-ip` value and a made-up email, then confirm in `rate_limits` that the `stu:ip:` key shows your real IP, not the false value.
1. **P3:** upgrade Next.js, then repeat all checks and the local run.
2. **T1** and the rest of **B4:** prove answers cannot be added or changed around submit.
3. Decide **B16** (admin sign-in) and **B7** (showing answers); fix **B8** and **B9**.
4. Release later changes from a branch after GitHub checks pass. A push to `main` can update the live app.
5. Railway and Neon staging (**P6, P11, B6**); check the visitor IP header with a faked value; run the full student and admin flow and cleanup.
6. Get Railway's confirmation for load testing (`abuse@railway.com`).
7. Load test: 20, 200, 1000, then 1000 again, each with a new test. Fix one thing at a time.
8. Backups and restore (**P8**), alerts (**P9**), then production.
9. After launch: remaining P1 items, then P2.

Two days is a target. The upgrade and any load-test fixes may take longer.

## 12. Ready for 1000 students only when
- [ ] Next.js update done, or its risk accepted in writing by the exam owner
- [ ] All code checks and GitHub checks pass
- [ ] Save-and-submit tests pass
- [ ] Visitor IP check passes on Railway
- [ ] Full student and admin flow and cleanup pass
- [ ] Two 1000-student runs: under 1% failed requests; slowest 5% under 2 s (login), 2.5 s (start), 500 ms (autosave), 3 s (submit)
- [ ] After each run, `loadtest:verify` passes for all 1000 students and saved answers are 100% intact
- [ ] Backup restore practised and alerts reach a real person

If students must all sign in or start in the same second, change the load test first: it currently spreads this over 60 seconds. No system can promise zero errors.

## 13. Environment variables
| Variable | Purpose |
|---|---|
| `DATABASE_URL`, `DIRECT_URL` | Neon pooled and direct addresses |
| `SESSION_SECRET` | Required, 32+ characters (not currently used to sign sessions) |
| `DOB_PEPPER` | 32+ characters. **Never change it once students exist** |
| `CRON_SECRET` | Protects cleanup |
| `R2_ACCOUNT_ID`, `R2_ACCESS_KEY`, `R2_SECRET_KEY`, `R2_BUCKET` | File storage |
| `NEXT_PUBLIC_TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET` | Login check |
| `LOGIN_IP_LIMIT` | `3000` for production |
| `CLIENT_IP_HEADER` | Empty on Railway |
| `GEMINI_API_KEY` | Optional; off for this launch |
| `SEED_ADMIN_EMAIL`, `SEED_ADMIN_PHONE` | Only when creating an admin |

Never commit `.env`.
