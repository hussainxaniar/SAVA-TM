# I-22 · Target list is fresh right after a move

**Sava TM task:** "Target list shows stale rows when you leave a list right after moving a task" (SAVA TM, Test & Debug)
**Model:** A (Opus 5.5), no implementer · **Branch:** `develop` · **State:** built 2026-10-11, not pushed

## What changed

- `src/hooks/use-list-view.ts`: a small "dirty lists" set (`markListDirty`, `clearListDirty`, `isListDirty`). `useListView` refetches on mount when its list is
  dirty, whatever the age of the cached rows, and clears the mark when a fetch returns.
- `src/hooks/use-task.ts` `useMoveTask`: marks the target list dirty in `onMutate`, before the action is sent.
- `tests/e2e/smoke.spec.ts`: flow 5 again opens the target list without waiting for the "Moved to" toast. Flow 4 now waits for the server's answer to
  "Add to list" before its full page load (a full load aborts a request that is still on its way; this was a flaw of the test, seen once today).

## What was verified

- With the move's answer held back 1.5 s in the browser and the target list opened at once: the moved row shows after about 0.4 s with the fix, and only
  after the answer arrives (about 1.6 s) without it.
- `pnpm typecheck`, `pnpm lint`, `pnpm test` (350), `pnpm e2e` 11/11.

## Honest note

The original report (row missing for more than 10 s) could **not** be reproduced today, with or without the fix: in every run the list corrected itself when
the move returned. So the assumption in the task ("the action's result is dropped") is not proven. The fix removes the dependence on the action's return for
the target list, which covers that case if it exists. "Add to list" and "Remove from this list" were not changed.
