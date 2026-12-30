# I-29 · Task search: ⌘K window and project search page

**Sava TM task:** `yw6cl84d0gvg8cao9l50r3jq` (SAVA TM)
**Model:** built by another AI agent on branch `feat/task-search` (`d5286b0`, `79ced72`), reviewed and fixed by Claude Sonnet 5.6
**Design:** Doop Canvas frames `5GZdBqwL1W` and `oAKWkgNwBx` (as reported by the builder; not compared in this review)
**State:** merged to `main` 2026-12-30. Migration `20261230070000_task_title_search_index` runs on deploy. No new dependency.

This ticket was written at merge time: the work arrived as a branch without one.

## What it does

- ⌘K / Ctrl+K, `/`, the sidebar field or the phone's All tasks header opens a search over task titles in the space.
  Open tasks only unless "Show completed" is on; 10 results per project, then "Show all N results in <Project>".
- `/s/[spaceId]/p/[projectId]/search`: relevance order, list chips, grouping by status, list or none.
- The migration enables `pg_trgm` and adds a partial GIN index on `Task.title`.

## Where it lives

`src/server/services/search.ts`, `src/server/actions/search.ts`, `src/lib/search.ts`, `src/hooks/use-search.ts`,
`src/components/search/`.

## Fixed in review

1. On the project search page, a new search for the same project from the ⌘K window was ignored and the old query was
   written back into the URL. The open page now takes it (`PROJECT_SEARCH_EVENT`).
2. Results turned into a loading skeleton on every keystroke, and Enter could open a result hidden behind it.
3. `%`, `_` and `\` acted as wildcards (`_` matched every task).
4. On a phone the ⌘K window's contents were 642px wide in a 343px dialog.
5. The 2,000-match scan cap now keeps the most recently updated tasks.

## Checks

`pnpm typecheck`, `pnpm lint`, `pnpm test` (428) and `pnpm build` pass; the migration applies locally with no schema drift.
Browser: search, highlight, open a task, project page, phone size. `pnpm e2e` not run.

## Left open

- In the ⌘K window on desktop the List column repeats the project name, so list names are cut to a letter or two.
- The shortcut hint reads ⌘K on Windows too (Ctrl+K works).
- The project page shows at most 250 matches without saying so.
- The blueprint still lists search under v1.1 and `/` as reserved (Section 9.7).
