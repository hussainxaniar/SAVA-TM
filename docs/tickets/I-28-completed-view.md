# I-28 · Completed view: recap, daily pace and leaderboard

**Sava TM task:** "Completed view: recap, daily pace and leaderboard" (SAVA TM, Features)
**Model:** built by Gemini through the GitHub API, reviewed and fixed by Claude Opus 5.6 · **Blueprint:** 6.2, 8.4, 9.5a
**Design:** Doop canvas, "Completed — Weekly + Pace & Leaderboard (Desktop)"
**State:** merged to `main` 2026-12-28 (pull request 2, merge `e37faaa`). No migration, no new dependency.

This ticket was written after the merge: the work arrived as a pull request without one.

## What it does

- New page `/s/[spaceId]/completed`, linked in the desktop sidebar and the phone's More tab.
- Periods: Today, This week (Monday first), This month, Custom (up to 366 days), with previous / next.
- **Daily pace:** total, change against the previous period, average, peak. Bars are days up to 14 days, else 7-day blocks counted
  from the first day of the range. Today shows the 7 days ending today.
- **Leaderboard:** the top 5 members by completed tasks. A task with several assignees counts for each. Click a member to filter.
- Tasks grouped by day, project or assignee; member and project filters; **Copy recap** (Markdown); **Reopen** with a 10 s Undo.
- Subtasks are listed as rows of their own ("in Parent"), not nested under the parent.

## Where it lives

- `src/server/services/completed.ts` (`getCompletedView`), `src/server/actions/completed.ts`, `src/lib/completed.ts` (pure helpers),
  `src/hooks/use-completed.ts`, `src/components/completed/`.
- `undoReopen` in `src/server/services/tasks.ts`.

## Fixed in review (`566587b`)

1. Enter / Space on Reopen reached the row and opened the task instead.
2. Undo completed the task again with the current time and the first Done status. `undoReopen` now restores the original status and
   time, read from the `TASK_REOPENED` activity row and never from the client. Tasks reopened before this version cannot be undone.
3. The first render used the server's time zone. The page now loads in the browser, like the calendar.
4. Task dialog edits did not refresh the view before the next 15 s poll.
5. "Updating…" flashed on every poll.

## Checks

- Typecheck, lint, 410 tests and the production build pass.
- Browser (desktop Chrome, server in UTC, browser in Asia/Kabul): time zone, Reopen by keyboard, Undo, dialog refresh, no console errors.
  The Chrome tab crashed once and not again in two full reruns; cause not found.
- **Not verified:** `pnpm e2e` was not run; no real phone; no dark mode check; not checked signed in on tm.sava.af.
