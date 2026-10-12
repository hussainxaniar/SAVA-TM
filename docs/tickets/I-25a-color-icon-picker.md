# I-25a · One color + icon picker for statuses and for the project

**Sava TM task:** "Project setting design update" · **Model:** I (GLM 5.3 Flash) · **Design record:** `docs/tickets/I-25-project-settings-design.md`
(approved by the owner 2026-10-11). The values below are the design; you do not need to open anything else.

> **Do not open image files.** Don't browse `node_modules`. One file per Write; keep files under ~250 lines (statuses-editor.tsx is longer already: edit it,
> do not rewrite it). Tabler icons only, theme tokens only (no hex except the color values that come from data), no new dependencies. Never touch
> `prisma/`, `src/server/`, `src/lib/`, `src/hooks/`, `src/components/ui/`, `src/components/project-icon.tsx`, `package.json`.
> Never run git commit / stash / checkout.

## Architect part (done, do not change)

- `ProjectIcon` from `@/components/project-icon`: `<ProjectIcon icon={project.icon} color={project.color} className="size-4" />` draws the project's
  filled icon in its color (the folder when `icon` is null). `PROJECT_ICON_COMPONENTS` in the same file maps every key to its icon component.
- `PROJECT_ICON_KEYS`, `PROJECT_ICON_LABELS`, `projectIconKey(value)` from `@/lib/project-icons` (24 keys).
- `updateProjectAction({ projectId, icon })` accepts a key or `null`; `updateStatusAction({ statusId, color })` / `({ statusId, icon })` exist already.
- The DTOs now carry the icon: `ListViewDTO.project.icon`, `TaskDetailDTO.project.icon`, the doc view's `doc.projectIcon`, the sidebar's `project.icon`,
  `ProjectSettingsDTO.project.icon`.

## What to build

1. **NEW `src/components/project-settings/color-icon-picker.tsx`** (`"use client"`), export `ColorIconPicker`:
   ```ts
   type Props = {
     label: string;                         // aria-label of the trigger button
     triggerClassName: string;              // classes of the trigger button
     trigger: React.ReactNode;              // what the button shows (a glyph or an icon)
     colors: readonly { name: string; value: string }[];
     color: string;
     onColorChange: (value: string) => void;
     children?: React.ReactNode;            // the "Icon" part; omitted = colors only
   };
   ```
   Built on `Popover`, `PopoverTrigger`, `PopoverContent` from `@/components/ui/popover` (trigger: `render={<button type="button" aria-label={label} className={triggerClassName} />}`).
   `PopoverContent`: `align="start"`, class `flex w-[300px] flex-col gap-2.5 rounded-xl p-3`.
   Content, top to bottom:
   - a label "Color": `text-xs font-medium text-muted-foreground`;
   - the swatches in ONE horizontal row: `<div role="radiogroup" aria-label="Color" className="flex gap-2 p-0.5">`, each
     `<button type="button" role="radio" aria-checked aria-label={c.name} title={c.name} className="size-5 shrink-0 rounded-full" style={{ backgroundColor: c.value }}>`;
     the chosen one also gets `ring-2 ring-offset-2 ring-offset-popover` and `style={{ backgroundColor: c.value, "--tw-ring-color": c.value }}`
     (cast the style object to `React.CSSProperties`);
   - only when `children` is given: a divider `<div className="h-px bg-border" />`, a label "Icon" (same classes as "Color"), then `children`.
   The popover stays open after a choice (the user may pick a color and then an icon); it closes on an outside click or Escape.
   The trigger must stop `pointerdown` from bubbling (`onPointerDown={(e) => e.stopPropagation()}`): status rows drag from anywhere.
2. **`src/components/project-settings/statuses-editor.tsx`**, in `StatusRowItem`: remove the color dot `DropdownMenu` and the `StatusIconPicker` usage
   (delete the `StatusIconPicker` function and imports that become unused). In their place ONE `ColorIconPicker`:
   `label="Color and icon"`, `triggerClassName="flex size-7 shrink-0 items-center justify-center rounded-md hover:bg-pill data-[popup-open]:bg-pill"`,
   `trigger={<StatusGlyph status={status} statuses={allStatuses} size={18} />}`, `colors={STATUS_COLORS}`, `color={status.color}`,
   `onColorChange={(v) => void setColor(v)}`. For `status.category === "ACTIVE"` pass as children the existing
   `<StatusIconOptions color={status.color} current={…same expression as today…} onSelect={(key) => void setIcon(key)} />` (move `setIcon` into
   `StatusRowItem`: `updateStatusAction({ statusId: status.id, icon: key })`, toast on error). For To do and Done statuses pass no children
   (their icon is fixed), so the picker shows colors only. Keep `StatusIconOptions` and the "new status" form as they are.
   Change the section's helper text to: "Drag to reorder. Click a status icon to change its color and icon. A project always keeps at least one To do and one Done status."
3. **`src/components/project-settings/project-details-form.tsx`**: new prop `icon: string | null`. Remove the whole "Color" block (label and circles).
   Left of the name input, inside the same row, a `ColorIconPicker`: `label="Project color and icon"`,
   `triggerClassName="flex size-9 shrink-0 items-center justify-center rounded-lg border border-input hover:bg-pill data-[popup-open]:ring-2 data-[popup-open]:ring-ring data-[popup-open]:ring-offset-2 data-[popup-open]:ring-offset-background"`,
   `trigger={<ProjectIcon icon={icon} color={color} className="size-5" />}`, `colors={PROJECT_COLORS}`, `color`, `onColorChange={(v) => void setColor(v)}`,
   children: `<div role="radiogroup" aria-label="Icon" className="flex flex-wrap gap-0.5">` with one button per `PROJECT_ICON_KEYS` entry:
   `type="button" role="radio" aria-checked={key === projectIconKey(icon)} aria-label={PROJECT_ICON_LABELS[key]} title={…}`,
   classes `flex size-8 items-center justify-center rounded-md hover:bg-pill` plus `bg-selected hover:bg-selected` when chosen; inside it the icon component
   from `PROJECT_ICON_COMPONENTS[key]` with `className="size-[18px]"` and `style={{ color }}`. A click calls `updateProjectAction({ projectId, icon: key })`
   (toast on error). Under the row a hint: `<p className="text-[13px] text-muted-foreground">Click the icon to change the project's color and icon. It shows in the sidebar and in every breadcrumb.</p>`.
   `src/app/(app)/s/[spaceId]/p/[projectId]/settings/page.tsx`: pass `icon={settings.project.icon}`.
4. **Show the project icon instead of the 8px color square** (keep the surrounding markup and spacing; replace only the square `<span … style={{ backgroundColor: … }} />`):
   - `src/components/sidebar/project-tree.tsx` (the block `{project.icon ? (<span …>{project.icon}</span>) : (<span … />)}` becomes
     `<ProjectIcon icon={project.icon} color={project.color} className="mx-0.5 size-4" />`);
   - `src/components/tasks/list-header.tsx` (`data.project`), `src/components/task-dialog/task-dialog.tsx` (`task.project`),
     `src/components/docs/doc-view.tsx` (`doc.projectIcon`, `doc.projectColor`): `className="size-3.5"`;
   - phone: `src/components/mobile/task-body.tsx` (`task.project`), `src/components/mobile/list-menu-sheet.tsx` (`data.project`),
     `src/components/mobile/doc-view.tsx` (`doc.projectIcon`), `src/components/mobile/all-tasks-view.tsx` (`project`): `className="size-4"`.
   Do NOT change the small squares in task rows, My Tasks, the calendar or quick add.

## Acceptance

- [x] Project settings: no color dot beside a status; clicking a status icon opens one popover with the ten colors in one row and, for Active statuses, the
      four fills under a divider; To do and Done show colors only. Choosing a color or a fill updates the row.
- [x] Project settings: an icon button left of the project name opens the same kind of popover with the ten project colors and 24 filled icons; choosing
      updates the button, and after a reload the sidebar and the list header show the project's icon in its color.
- [x] Status rows still drag to reorder, and opening the picker does not start a drag.
- [x] `pnpm typecheck && pnpm lint && pnpm test` pass with no warnings.

## Completion record (2026-10-11)

GLM 5.3 Flash, one dispatch; all four parts done as written, accepted without changes. Not checked in a browser: dragging a status row after this change
(the acceptance box is ticked from the code: the trigger stops `pointerdown`, the rest of the row is untouched).
