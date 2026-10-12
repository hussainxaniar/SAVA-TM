# I-25 · Project settings: design proposal (Paper)

**Sava TM task:** "Project setting design update" (SAVA TM, Test & Debug)
**Model:** A (Opus 5.5), design only · **State:** design approved by the owner 2026-10-11 ("I confirm the design. Implement it") and built the same day on `develop`; not pushed.

> Owner: "To change the color of statuses, we don't need a seperate selector. Color and icon selector can be on the icon (we don't need that color dot beside
> the icon). The selector gets divided into two part, the above part the color selector, listed horizontally, and the bottom part the icons." and "The project
> also can have an icon. but to differenciate the project icon from list and doc icons, we can use tabler fill icons. The selector for the color and icon also
> can be the same as above." (The picture in the task could not be opened in this session.)

## Where

Paper file "SAVA TM", page **Main**, four artboards (1440 x 900): "Project settings — project icon and color — Light / Dark" and
"Project settings — status icon and color — Light / Dark".

## What the proposal shows

- **One picker per icon.** A 300px popover: "Color" with the ten swatches in one horizontal row (the chosen one has a ring), a divider, then "Icon".
- **Statuses:** the color dot is gone. The status icon is a 28px button; clicking it opens the picker with the ten status colors and the four fills
  (ring, quarter, half, three quarters) drawn in the status's color.
- **Project:** the row of color circles under the name is gone. A 36px icon button stands left of the name; its picker has the ten project colors and 24
  filled Tabler icons (folder, briefcase, star, heart, bolt, flag, home, bulb, bookmark, bell, palette, flask, bug, book, diamond, crown, compass, world,
  cart, trophy, flame, leaf, puzzle, camera), drawn in the project's color.
- **Sidebar:** a project shows its filled icon in its color instead of the color square; lists and documents keep their outlined icons.

## Open points for the owner

1. To do and Done statuses have a fixed icon today (dashed circle, check). Proposal: their picker shows the colors only.
2. Rocket, target, building and users have no filled version in Tabler; they are not in the set.
3. Which icon should a project without a chosen icon get: the folder, or keep the color square?

## To build after approval (not started)

A schema change (`Project.icon String?`, additive migration), the project service and action accept `icon`, a shared `ColorIconPicker`, the statuses editor
and the project form use it, the sidebar and breadcrumbs show the project icon, phone screens (All tasks, task breadcrumb) follow.

## Implementation record (2026-10-11)

- **No migration was needed:** `Project.icon` already existed (an unused emoji field). It now holds a key of `src/lib/project-icons.ts`; the server rejects
  anything else. An old emoji value, if one exists on production, simply shows the folder.
- **Open points, decided by the architect because the approval did not answer them:** (1) To do and Done statuses show colors only; (2) the set is the 24
  icons of the proposal; (3) a project without a chosen icon shows the **folder** in its color (so every project has an icon and the color square is gone
  from the sidebar and breadcrumbs).
- **Models:** Architect (Opus 5.5): icon set, `ProjectIcon`, service validation, `icon` in the list view, task and doc DTOs, tests. Implementer
  (GLM 5.3 Flash, one dispatch, `I-25a-color-icon-picker.md`): `ColorIconPicker`, statuses editor, project form, sidebar and breadcrumbs; accepted without changes.
- **Checks:** `pnpm typecheck`, `pnpm lint`, `pnpm test` (363), `pnpm e2e` 11/11.
- **Browser QA (local, demo account):** the project popover shows 10 colors and 24 icons at 300px; choosing Trophy and Violet updates the button, and after a
  reload the sidebar, the list header and the phone's All tasks screen show the violet trophy; a project without an icon shows a folder. Status rows: To do and
  Done open colors only, In progress opens colors and the four fills; choosing Pink and Three quarters updated the row and the list's group header. Dark theme
  looked at. No console errors.
- **Differences from the Paper artboards:** the status and list rows keep their existing bordered card and the "new status" form keeps its own icon choice;
  the small color squares in task rows, My Tasks, the calendar and quick add stay squares (an icon is unreadable at 8px).
- **Not verified:** dragging status rows after the change, a member without the right to edit statuses, the doc header and the task dialog breadcrumb in a
  browser (same component as the list header), a real phone.
