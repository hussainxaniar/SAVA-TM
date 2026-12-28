# I-28 · Completed view: recap, daily pace and leaderboard

**Sava TM task:** "Completed view: recap, daily pace and leaderboard" (SAVA TM, Features)
**Model:** built by Gemini through the GitHub API, reviewed and fixed by Claude Opus 5.6 · **Blueprint:** 6.2, 8.4, 9.5a
**Design:** Doop canvas, "Completed — Weekly + Pace & Leaderboard (Desktop)"
**State:** merged to `main` 2026-12-28 (pull request 2, merge `e37faaa`). No migration, no new dependency.

This ticket was written after the merge: the work arrived as a pull request without one.

## What it does

- New page `/s/[spaceId]/completed`, linked in the desktop sidebar and the phone's More tab.
- Periods: Today, This week (Monday first), This month, Custom (up to 366 days), with previous / next.
- **Daily pace:** total, change against the previous period, average, peak. One bar per day up to 31 days, else 7-day blocks
  counted from the first day of the range; days to come are faded. Today shows the 7 days ending today.
- **Leaderboard:** the top 5 members by completed tasks, with the credit order below. Click a member to filter.
- Tasks grouped by day, project or assignee; member and project filters; **Copy recap** (Markdown); **Reopen** with a 10 s Undo.
- Subtasks sit under their parent when both are in the same group, collapsed by default ("3 subtasks"; open ones are remembered per
  browser). Otherwise the subtask is a row of its own ("in Parent"). Counts always include subtasks.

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

## Follow-up, 2026-12-28 (owner's feedback on the live page)

- **Credit:** a task counts for its assignees; else for those of the nearest assigned ancestor (people usually assign only the
  parent); else for the person who completed it. No "done by" column: it is the actor of the activity row written with `completedAt`
  (`loadCredits`). A completion caused by an Admin changing a status's category has no such row, so it can count for nobody.
  The member filter, group by assignee and Copy recap use the same credit; the Assignee column still shows real assignees.
- The leaderboard count says "N tasks", and the share is of all completed tasks (it was of assigned ones only).
- The pace average covers the charted days up to today (Today divided one day's total; This week counted days to come).
- Checks: typecheck, lint, 412 tests, production build; desktop Chrome in dark mode and at phone width. `pnpm e2e` not run.

## Follow-up 2, 2026-12-28 (approved by the owner: "Build both")

- **Collapsible subtasks:** `nestCompletedRows` in `src/lib/completed.ts`. Desktop: the list view's arrow; phone: tap the count. The task
  dialog's up / down follows the visible rows, the group header says "6 · incl. 4 subtasks", and Copy recap indents subtasks.
- **This month:** 31 thin daily bars; labels on the 1st, 8th, 15th, 22nd, 29th and today; phones hide the counts above the bars.
- Checks: typecheck, lint, 416 tests, production build; desktop Chrome and phone width, light and dark. `pnpm e2e`: 11/11 on the second
  run; on the first, flow 8 (calendar drag) found one of its two blocks after the reload. Cause not found; the calendar was not changed.
- **Chart hover (asked for by the owner the same day):** hovering a bar lights up its column and shows the date and count at once; on
  touch a tap does the same; by keyboard, focus the chart and use the arrow keys, Home / End and Escape. Replaces the browser tooltip.
- **Bar heights (reported by the owner the same day):** a 12px minimum made 1, 5 and 12 tasks look alike next to a day of 58. Fills now grow
  evenly from just above the empty stub (`paceBarHeight`).
- **Leaderboard shares (asked for by the owner the same day):** the percentage was of all completed tasks, so shared tasks pushed the sum
  over 100% (99% + 21%). It is now each member's part of all credits, labelled "share", and adds up to 100% apart from rounding.
