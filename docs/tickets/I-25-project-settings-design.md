# I-25 · Project settings: design proposal (Paper)

**Sava TM task:** "Project setting design update" (SAVA TM, Test & Debug)
**Model:** A (Opus 5.5), design only · **State:** proposal drawn 2026-10-11, waits for the owner's review. Nothing built.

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
