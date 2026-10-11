# I-23 · Bigger target for the collapse / expand arrow of a task

**Sava TM task:** "The touchpoint for collaps/expand icon for each task is too tight." (SAVA TM, Test & Debug; no description)
**Model:** A (Opus 5.5) · **Branch:** `develop` · **State:** built 2026-10-11, not pushed

- `src/components/tasks/task-row.tsx`: the arrow is still 12px, but its button is now the full row height and reaches 8px into the gutter on the left
  (28 x 36 instead of 12 x 12). It also darkens on hover. The status icon on its right is not covered.
- `src/components/mobile/list-view.tsx`: the status group header's button on the phone list page is the full 44px high (it was as high as its content).
- Verified in a browser: a click 6px left of the arrow and near the top of the row collapses and expands the subtasks and does not open the task.
- Assumption: the task meant the arrow beside a task with subtasks in the desktop list. Phone rows have no such arrow.
