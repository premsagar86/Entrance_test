# Tab-Switch, Fullscreen, PC Lockdown & Countdown Timer — Architecture & Build Plan

## 1. Why the Screenshot Showed `"1 extra platform tab"` When 4 Chrome Tabs Were Open

In the Chrome screenshot of `https://entrance-test-snowy.vercel.app`, 4 browser tabs are open:
1. `Aptitude Test Platform` (`entrance-test-snowy.vercel.app`) — current exam tab
2. `Aptitude Test Platform` (`entrance-test-snowy.vercel.app`) — 2nd tab on the same site
3. `All workflows` (`github.com`)
4. `outstanding-commitment` (Railway)

### A. Browser Same-Origin Policy & OS Sandbox
- `src/lib/tab-guard.ts` coordinates tabs using `localStorage` (`aptitude:open-tabs`) and `BroadcastChannel("aptitude:tab-guard")`.
- Every browser strictly isolates `localStorage` and `BroadcastChannel` by **origin** (`scheme + host + port`).
- Because Tab 1 and Tab 2 share `https://entrance-test-snowy.vercel.app`, they can detect each other and reported **1 extra platform tab**.
- Tab 3 (`github.com`), Tab 4 (Railway), and desktop PC apps (Discord, VS Code, Notepad, etc.) live outside your origin and outside the browser sandbox. **No JavaScript running inside a normal webpage can inspect, count, or close tabs on other websites, nor list or stop other Windows/macOS applications.**

### B. Three Existing Bugs Inside Same-Origin Tab Detection (`src/lib/tab-guard.ts`)
Even when multiple tabs of *your own* platform (`entrance-test-snowy.vercel.app`) are open, the current code has 3 gaps:
1. **Background Timer Throttling vs `STALE_MS = 3200`:**
   - `src/lib/tab-guard.ts` refreshes `localStorage` every `1000 ms` (`HEARTBEAT_MS`) and removes peers older than `3200 ms` (`STALE_MS`).
   - Chrome throttles `setInterval` on inactive background tabs (often down to once every ~60 seconds). Background platform tabs stop pinging, get pruned after 3.2 seconds, and stop being counted.
2. **Pages Missing `useTabGuard`:**
   - `useTabGuard` is only mounted in `src/components/AdminNav.tsx` (sidebar layouts) and `src/components/TestRunner.tsx`.
   - Tabs open on `/`, `/login`, `/register`, or `/result/[id]` are not wrapped by the sidebar and never register themselves.
3. **`window.close()` Blocked on User-Opened Tabs:**
   - The **Close other tabs** button sends `CLOSE_OTHERS`, which calls `window.close()` on `portal` tabs. Chrome blocks `window.close()` unless that tab was opened by script (`window.open()`). Tabs opened manually (`Ctrl+T`, bookmarks, typed URL) ignore `window.close()`.

---

## 2. Approach Comparison: Stopping All Tabs & PC Applications

| Approach | Detects/closes extra platform tabs | Sees/closes third-party tabs (`github.com`, etc.) | Stops other PC applications (`Alt+Tab`, apps) | Practicality |
|---|---|---|---|---|
| **Plain Web App (Next.js in Chrome)** | Yes (once fixed) | **No** (can only warn on focus loss *during* the exam) | **No** | Zero install; good for practice tests |
| **Web App + Browser Extension** | Yes | Yes (`chrome.tabs.query`) | **No** | Students can disable extension or switch browsers |
| **Custom Electron / Tauri Desktop App** | Yes | Yes | Partial (requires code signing & anti-VM work) | High build/maintenance overhead |
| **Safe Exam Browser (SEB) + Existing Web App** | **Yes** (single locked kiosk) | **Yes** (tabs disabled) | **Yes** (blocks/terminates prohibited processes) | **Best fit** — industry standard, free, backend-verifiable |

---

## 3. Plan & Approach: Multi-Tab & PC Lockdown (2-Layer Architecture)

### Layer 1 — Harden Normal Browser Mode (`src/`)
1. **Replace `3.2s` heartbeat polling with Web Locks (`navigator.locks`) in `src/lib/tab-guard.ts`:**
   - Each open platform tab holds a browser-managed lock named `aptitude:tab:${selfId}` using an unresolved Promise (`navigator.locks.request(..., () => new Promise(() => {}))`).
   - Browser locks do not expire when Chrome throttles background JS timers, and release instantly when a tab closes or crashes.
   - `await navigator.locks.query()` returns the exact live count of open platform tabs across all states, keeping `BroadcastChannel` as a real-time signal and fallback.
2. **Global Tab Registration in `src/app/layout.tsx`:**
   - Mount a client tab-registration wrapper inside `<MotionRoot>` so `/`, `/login`, `/register`, `/admin/*`, and `/result/*` all register as `"portal"` tabs (upgraded to `"exam"` on `/test/[id]`).
3. **Neutralize Tabs Chrome Refuses to `window.close()`:**
   - On `CLOSE_OTHERS`, attempt `window.close()`; if still open after ~150 ms, lock that background tab behind an inert blocking overlay (`"Exam active in another tab — close this tab"`).
4. **Pre-Start Screen & Display Checks in `src/components/TestRunner.tsx`:**
   - Check multi-monitor (`window.screen.isExtended`) and split-screen window width before unlocking start.
   - Enforce `requestFullscreen({ navigationUI: "hide" })`.
   - Keep runtime `visibilitychange`, `window.blur`, and `fullscreenchange` enforcement so switching to *any* external tab or desktop application during the test immediately triggers a violation.

### Layer 2 — True PC & All-Tab Lockdown via Safe Exam Browser (SEB)
1. **OS/Process Lockdown via `.seb` Configuration:**
   - Configure SEB to open `https://entrance-test-snowy.vercel.app/test/<id>` in single-window kiosk mode (disabling new tabs, DevTools, print, copy-paste, `Alt+Tab`, Task Manager, and screen capture).
   - Add `prohibitedProcesses` (Chrome, Edge, Firefox, Discord, Slack, Telegram, OBS, Snipping Tool, TeamViewer, etc.) with `allowSwitchToApplications = false` so SEB refuses to launch the test until all other running PC apps are stopped.
2. **Backend Cryptographic Verification (`backend/prisma/schema.prisma`, `prisma/schema.prisma`, `backend/src/routes/student.ts`):**
   - Add `requireSeb Boolean @default(false)` and `sebConfigKeyHash String?` to the `Test` model.
   - Verify `X-SafeExamBrowser-ConfigKeyHash` / `X-SafeExamBrowser-RequestHash` (`SHA-256(fullRequestUrl + configKeyHash)`) on `POST /api/student/tests/:id/start`, `PUT /api/student/attempts/:id/answers`, and `POST /api/student/attempts/:id/submit` when `requireSeb` is `true` (accounting for Vercel proxy `X-Forwarded-Host` so URL hashes match).
   - Reject requests from regular Chrome with `403` (`"This test must be opened in Safe Exam Browser."`).
3. **Frontend & Admin Integration:**
   - Admin toggle + `.seb` config download/key hash input per test.
   - In `TestRunner.tsx`, if `requireSeb` is enabled and opened outside SEB, lock **Start** and show a **`Launch in Safe Exam Browser`** (`sebs://...`) button plus SEB install link.

---

## 4. Plan & Approach: 3-Switch Autosave + Decreasing Countdown Timer (Dashboard & Exam View)

### Part A — Clarify & Align the 3-Switch Autosave Rule
**What the codebase does right now:**
- `backend/src/lib/attempt-events.ts` and `src/lib/attempt-events.ts` set `MAX_TAB_WARNINGS = 3`.
- In `src/components/TestRunner.tsx`, every violation (`TAB_HIDDEN`, `WINDOW_BLUR`, `FULLSCREEN_EXIT`, `DUPLICATE_TAB`) immediately flushes pending answers (`flush(true, true)`) to `PUT /api/student/attempts/:id/answers`.
- In `backend/src/routes/student.ts`, violations `1`, `2`, and `3` show warnings (`Warning 1/3`, `2/3`, `3/3`), and **`violationCount > MAX_TAB_WARNINGS` (4th violation)** sets `autoSubmitted = true` and finalizes the attempt.

**Recommended Build Change (if auto-submit must happen ON the 3rd switch):**
- If you want **3rd tab switch = immediate final autosave + auto-submit** (instead of 3 warnings + submit on 4th):
  - **Best approach:** Set `MAX_TAB_WARNINGS = 2` (or update the threshold in `backend/src/routes/student.ts` from `violationCount > MAX_TAB_WARNINGS` to `violationCount >= 3`) so:
    - **1st switch:** Autosaves answers + Warning `1 of 2` (or `1/3` strikes used).
    - **2nd switch:** Autosaves answers + Final warning `2 of 2` (`"Next violation will autosave and submit your test"`).
    - **3rd switch:** Immediately autosaves all answers (`flush(true, true)`) and auto-submits (`finalizeAttempt(attemptId, "SUBMITTED", ...)`).
  - Keep all threshold numbers driven from `MAX_TAB_WARNINGS` / `serverMax` returned by `/start` and `/events` so frontend modals, intro rules, and backend enforcement never drift out of sync.

---

### Part B — Live Decreasing Countdown Timer on the Student Dashboard (`src/components/StudentTests.tsx`)
**Current Gap:**
- `backend/src/routes/student.ts` (`GET /api/student/tests`) **already returns** `expiresAt` (for `in_progress` tests), `startAt`, `endAt`, and `serverNow`.
- However, `src/components/StudentTests.tsx` does **not** include `expiresAt` or `serverNow` in its `Item` type and only prints static duration (`{t.durationMin} min`).

**Approach (Best Fit — Single Server-Synced Clock):**
1. **Create Shared Server-Clock & Countdown Utility (`src/lib/countdown.ts`):**
   - Extract `formatCountdown(ms)` (supporting `Dd HH:MM:SS` for multi-day upcoming tests and `HH:MM:SS` / `MM:SS` for active tests) so both `StudentTests.tsx` and `TestRunner.tsx` use identical formatting.
   - Track `serverOffsetMs = res.data.serverNow - Date.now()` so the timer follows the server clock even if a student's PC clock is wrong.
   - Run **one** lightweight `1000 ms` `setInterval` inside `StudentDashboard` (`nowMs = Date.now() + serverOffsetMs`) and pass `nowMs` down to cards—avoiding multiple per-card intervals.
2. **Update `StudentTests.tsx` Data Model:**
   - Extend `Item` with `expiresAt: string | null`.
   - Read `res.data.serverNow` in `StudentDashboard` (and update `peekApi` type accordingly).
3. **Display Decreasing Countdowns in Both the Hero Focus Card & Every `TestRow`:**
   - **`in_progress` (`t.expiresAt`):** Show a live pulsing countdown pill **`Time left: MM:SS`** (amber under 15 min, red under 5 min).
   - **`upcoming` (`t.startAt`):** Show a live countdown **`Opens in HH:MM:SS`** (or `Xd Xh Xm Xs`) instead of only a static date string.
   - **`open` with `t.endAt`:** Show test duration (`60 min`) plus a live **`Closes in ...`** badge when a closing deadline is set.
4. **Automatic State Transition at `00:00`:**
   - When any visible countdown reaches `<= 0` (guarded once per test ID to prevent request loops), automatically trigger a single refresh of `GET /api/student/tests` so `upcoming` transitions to `Available (Start test)` and expired `in_progress` transitions to `Time ran out` live on the dashboard.

---

### Part C — Decreasing Countdown Timer After Starting the Test (`src/components/TestRunner.tsx`)
**Current State & Gaps:**
- Active test (`phase === "running"`) already renders a sticky header countdown (`role="timer"`, updating every `500 ms` via `expiresAt - (Date.now() + offset.current)`), turning amber under 15 min and red under 5 min.
- **Gaps to close:**
  1. **Intro / Resume Screen (`phase === "intro"`):** When resuming an `in_progress` test, `info.expiresAt` is already ticking down on the server, yet the resume card only displays static duration (`60 min`). Show the live decreasing **`Time remaining: MM:SS`** badge directly on the resume card.
  2. **Sidebar Timer Card (`phase === "running"`):** Add a dedicated **Time Remaining** panel at the top of the right-hand **Question palette** (`<aside>`) with a smooth decreasing time-left progress bar (`remaining / (durationMin * 60_000)`), ensuring the timer stays prominent even on tall question pages.
  3. **Warning Modal Live Timer:** Inside the tab-switch warning modal (`warningModal`), render the live ticking `fmt(remaining)` badge so the student can see that the server clock continues counting down while they read the warning.
  4. **Shared Clock Math:** Use the same `src/lib/countdown.ts` formatting and server-offset calculation as the dashboard so switching between `/dashboard` and `/test/[id]` never shows mismatched seconds.

---

## 5. Implemented Updates (Exit/Continue Tab-Switch Violations + Dashboard Timer)

1. **Coming Out of an Active Test Counts as a Tab Switch (`src/components/TestRunner.tsx`):**
   - While `phase === "running"`, navigating away (Browser Back, route change unmount) or unloading/closing the tab (`pagehide`) calls `recordExitViolation()` once, which flushes pending answers (`flush(true, true)`), flushes buffered events, invalidates `/api/student/` cache, and sends `{ type: "TAB_HIDDEN" }` (`keepalive: true`) to `POST /api/student/attempts/:id/events`.
2. **Decreasing Countdown Timer Left of `Continue test` (`src/components/StudentTests.tsx`, `src/lib/countdown.ts`):**
   - Reads `expiresAt` and `serverNow` from `GET /api/student/tests` and ticks with a single server-synced `useServerNow` clock.
   - Displays a live decreasing `CountdownPill` (`MM:SS left` / `HH:MM:SS left`) immediately to the **left** of **Continue test** in both the hero banner ("Pick up where you left off") and the test card list (plus `Opens in` / `Closes in` for scheduled tests), and auto-refreshes the dashboard when a deadline reaches `00:00`.
   - Also displays the live decreasing `Time left` card on the `phase === "intro"` resume screen and a **Time remaining** card above the **Question palette** sidebar in `src/components/TestRunner.tsx`.
3. **Tapping `Continue test` (or Direct Resume) Counts as a Tab Switch (`src/components/StudentTests.tsx`, `backend/src/routes/student.ts`):**
   - Tapping **Continue test** on `/dashboard` records a `"TAB_HIDDEN"` violation on `POST /api/student/attempts/:attemptId/events`; if that hits the warning limit (`autoSubmitted: true`), it redirects directly to `/result/:attemptId` instead of re-opening the test.
   - Resuming an `IN_PROGRESS` attempt directly via `POST /api/student/tests/:id/start` without `resumeCounted: true` (e.g. direct URL or refresh) also increments the violation count via shared `recordAttemptEvents()` and auto-submits (`409`, `finished: true`) if over `MAX_TAB_WARNINGS`.
