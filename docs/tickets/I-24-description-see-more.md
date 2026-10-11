# I-24 · Long descriptions open collapsed to 5 lines with "See more"

**Sava TM task:** "Task description should show only 5 lines by default and the rest should be visible only when the user clicks "see more"" (SAVA TM, Test & Debug)
**Model:** A (Opus 5.5) · **Branch:** `develop` · **State:** built 2026-10-11, not pushed

> Owner: "Like description in ClickUp" (the picture in the task could not be opened in this session).

- `src/components/task-dialog/description-editor.tsx` (used by the desktop dialog and the phone task screen): a description longer than 5 text lines opens
  clipped at the end of the fifth line with a fade and a "See more" button; "See less" folds it again. Paragraph spacing is not counted as a line; an image
  counts by its height. Putting the caret in the description expands it, so nobody types in a clipped box. A description of 5 lines or fewer has no button.
- The state is not remembered: every time a task opens, a long description is collapsed.
- Verified in a browser, desktop and emulated iPhone: 5 lines → no button; longer → "See more", five lines visible; expand, collapse; no console errors.
- Not verified: the picture's exact look (label wording, position), descriptions with images, dark theme.
