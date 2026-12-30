# Build progress

Single-glance status for all 22 tickets. Update this file and the matching
`docs/tickets/T-XX.md` whenever a ticket changes state.

| ID | Title | Model | State | Commit |
|----|-------|-------|-------|--------|
| T-01 | Scaffold, tooling, deploy | A | ✅ done | ff03725 |
| T-02 | Schema, migration, seed, position helper | A | ✅ done | 2795b93 |
| T-03 | Auth and guards | A | ✅ done | c58af5a |
| T-04 | Spaces and onboarding | A + I | ✅ done | 80e0a5e |
| T-05 | Members and invite links | A + I | ✅ done | faf7831 |
| T-06 | Projects and sidebar | I | ✅ done | 37f97e1 |
| T-07 | Statuses and lists settings | A + I | ✅ done | 4225c41 |
| T-08 | Task services core | A | ✅ done | dd513d9 |
| T-09 | List view | I | ✅ done | 93ba0f7 |
| T-10 | Quick add and parser | I | ✅ done | b967520 |
| T-11 | Task dialog shell | I | ✅ done | c3beaf7 |
| T-12 | Subtasks and display modes | A + I | ✅ done | ccbc509 |
| T-13 | Move and add-to-list | A + I | ✅ done | 07df9a0 |
| T-14 | Assignees, dates, priority | I | ✅ done | 48e7deb |
| T-15 | Comments and activity feed | A + I | ✅ done | bf7cb9e |
| T-16 | My Tasks | I | ✅ done | 7a9b5a2 |
| T-17 | Calendar and time blocks (local) | A + I | ✅ done | fb9fd9e |
| T-18 | Google connect and push | A | 🔄 built, awaiting a real Google test | 470304e |
| T-19 | Google pull and reconciliation | A | 🔄 built, awaiting a real Google test | 979b2a9 |
| T-20 | Docs and pages | A + I | ✅ done | 6349768 |
| T-21 | Polish: shortcuts, empty states, responsive | I | ✅ done (Flash output reviewed, 5 review fixes, browser-tested) | see git log |
| T-22 | E2E tests and production release | A + I | ✅ done (smoke suite `pnpm e2e` passes locally; production live at tm.sava.af and in daily use; blueprint 13.5 updated). **Open item: database backups (postponed by the owner, 2026-10-08)** | see git log |
| T-23 | API tokens and MCP server (added after v1, blueprint Section 15) | A + I | ✅ built and tested locally; **awaiting push + a real client check on tm.sava.af** (`docs/tickets/T-23.md`) | see git log |

Follow-up improvements (2026-10-02, requested by the owner; all built, reviewed and browser-tested):

| ID | What | Ticket | State |
|----|------|--------|-------|
| I-01 | Images in docs: paste/drop/toolbar upload, resizable | `docs/tickets/I-01-images.md` | ✅ |
| I-02 | Rich-text task descriptions (selection toolbar, checklists, links, images) | `I-02-description.md` | ✅ |
| I-03 | "New list" in the project menu; list icons (24 Tabler keys) | `I-03-lists.md` | ✅ |
| I-04 | In-progress statuses choose their icon (circle, ¼, ½, ¾); icons use the status color | `I-04-status-icons.md` | ✅ |
| — | Wider dropdown menus (labels never wrap) | (Architect, `ui/dropdown-menu.tsx`) | ✅ |

Work tracked on tm.sava.af (project SAVA TM; the owner's own tasks, planned 2026-10-09; order: I-05, Notification, calendar sidebar bug, list rename bug, AI MCP documents, table columns):

| ID | What | Ticket | State |
|----|------|--------|-------|
| I-05 | Activity logs: no subtask lines on the parent, no avatars on activity, Comments first when there are comments | `I-05-activity-logs.md` | ✅ built, browser-tested, pushed |
| I-06 | In-app notifications: bell with unread badge, list, mark read (blueprint Section 16; new `Notification` table, migration `20261009012006_notifications`) | `I-06-notifications.md` | ✅ built, browser-tested, pushed (2026-10-09; the deploy applies the migration) |
| I-07 | Calendar: scheduled tasks stay in the left rail ("My tasks") with their next slot, so they can take more slots | `I-07-calendar-rail.md` | ✅ built, browser-tested, e2e 11/11 locally, pushed (2026-10-09) |
| I-08 | TaskManagement skill: the Sava TM workflow for agents (`.claude/skills/task-management/SKILL.md`) | `I-08-task-management-skill.md` | ✅ written, awaiting the owner's additions; not pushed |
| I-09 | Sava ERP task-management skill (held uncommitted in the ERP repo at `React/sava/.claude/skills/sava-erp-tasks/`; copy in `docs/skills/sava-erp-task-management/`; also a document in the Sava ERP project) | `I-09-sava-erp-task-skill.md` | ✅ written; awaiting the owner's review and a commit in the ERP repo |
| I-10 | Documents in the MCP: `list_docs`, `get_page`, `create_doc`, `create_page`, `update_page` (Markdown in and out), image placeholders | `I-10-mcp-documents.md` | ✅ built, tested (295 tests), pushed and live on tm.sava.af (2026-10-09) |
| I-11 | Space in a list / status / project rename field started a keyboard drag (row went gray, space swallowed); fixed with a shared `rowKeyboardOnly` helper | `I-11-rename-space-bug.md` | ✅ fixed, browser-tested, 297 tests + e2e 11/11 locally; not pushed |
| I-12 | List rows: hover quick actions in the Assignee, Due and Priority columns (add or change from the row), and the list / My Tasks content at the design's 880px | `I-12-row-quick-actions.md` | ✅ built, reviewed, browser-tested, 297 tests + e2e 11/11 locally; not pushed |
| I-13 | Docs: the doc header title renames in place; MCP `rename_doc`; skills corrected for the document tools | `I-13-doc-header-rename.md` | ✅ built, browser-tested, 298 tests + e2e 11/11 locally; not pushed |
| I-14 | MCP: `add_task_to_list` and `remove_task_from_list` (agents can plan a task into Weekly Tasks); skills updated | `I-14-mcp-add-to-list.md` | ✅ built and tested locally (300 tests); not pushed |
| I-15 | Images for agents: `get_image`, `images` lists on `get_task` / `get_page`, Bearer access to `/api/images/<id>`, pages may embed only the space's own pictures | `I-15-mcp-images.md` | ✅ built and tested locally; not pushed |
| I-16 | Status icon centred on the task title in every row (was 3.3px too high): icon button and its wrapper are flex boxes | `I-16-status-icon-alignment.md` | ✅ fixed, measured before/after; 304 tests + e2e 11/11 locally; not pushed |
| I-17 | Documents link tasks: inline task chips (insert from a search), the task's Documents section, `DocTaskLink` index (migration `doc_task_links`), Markdown `[Title](task:ID)` and MCP support | `I-17-doc-task-links.md` (+ `I-17a-editor.md`, `I-17b-dialog.md`) | ✅ built, browser-tested, 314 tests + e2e 11/11 locally; **awaiting "push"** (runs a migration on production) |
| I-18 | Slash menu ("/") in docs and task descriptions: headings, lists, to-do, quote, code, divider, image, link task; new dependency `@tiptap/suggestion` | `I-18-slash-menu.md` (+ `I-18a-slash-list.md`) | ✅ built, browser-tested, 319 tests + e2e 11/11 locally; not pushed |
| I-19 | Google connect redirect (and the sign-in redirect) use `APP_URL` instead of the proxy's internal `localhost:3000` origin | `I-19-google-redirect-origin.md` | ✅ fixed, unit-tested; to confirm live after the push |
| I-20 | Mobile UI design in Paper (page "Mobile"): tokens, component sheet, 12 artboards in light and dark, exports in `docs/design/mobile/`, notes in `docs/design/mobile.md`. Design only, on branch `develop` | `I-20-mobile-design.md` | 🔄 drawn; **awaiting the owner's design review**, then the implementation tickets (M-01 to M-08 proposed) |
| M-01 to M-08 | Mobile UI implementation from the Paper design (phone layout below 768px: tab bar, My tasks, task details, calendar with long-press scheduling, All tasks, list page, documents, More, notifications), on branch `develop` | `M-00-mobile-implementation.md` (+ `M-01` to `M-07`) | ✅ built, reviewed, browser-tested at phone size, 329 tests + e2e 11/11 locally; **pushed to main 2026-10-11 (a4f0bf5), live on tm.sava.af; not yet tried on a real phone** |
| I-21 | Web push notifications (blueprint Section 17): the bell's notifications also arrive as system notifications when the app is closed; per-device switch (More tab, Integrations page); migration `web_push`; new dependency `web-push` | `I-21-web-push.md` (+ `I-21a-push-switch.md`) | ✅ built, real push tested in desktop Chrome, 350 tests + e2e 11/11 locally; **pushed to main 2026-10-11 (a4f0bf5; migration `web_push` deployed); stays off in production until the VAPID keys are set on the server; phones not tested** |
| I-22 | The target list is fresh right after a move (refetches on open, without waiting for the move to return); e2e flows 4 and 5 hardened | `I-22-stale-target-list.md` | ✅ built 2026-10-11 on `develop`, not pushed; the original report could not be reproduced |
| I-23 | Bigger click target for the collapse / expand arrow of a task (28 x 36) | `I-23-collapse-hit-area.md` | ✅ built 2026-10-11 on `develop`, not pushed |
| I-24 | Long task descriptions open collapsed to 5 lines with "See more" / "See less" (desktop and phone) | `I-24-description-see-more.md` | ✅ built 2026-10-11 on `develop`, not pushed |
| I-25 | Project settings: one color + icon picker on the status icon and on a new project icon (24 filled Tabler icons, shown in the sidebar and breadcrumbs); designed in Paper (page Main), approved and built | `I-25-project-settings-design.md` (+ `I-25a-color-icon-picker.md`) | ✅ built 2026-10-11 on `develop`, 363 tests + e2e 11/11, checked in a browser; no migration; not pushed |
| I-26 | Mentions (blueprint Section 18): "@" lists the members in comments and task descriptions, the chip "@Name", notification type `MENTIONED` in the bell and as web push; MCP `@[Name](user:<id>)`; migration `mentions` | `I-26-mentions.md` (+ `I-26a-mention-menu.md`) | ✅ built 2026-10-11 on `develop`, 363 tests + e2e 11/11, checked in a browser with two accounts; not pushed |
| I-27 | OAuth sign-in for the MCP server, so the Gemini web app and other chat apps can connect (blueprint Section 19; migration `mcp_oauth`) | `I-27-mcp-oauth.md` (+ `I-27a-oauth-ui.md`) | ✅ built 2026-12-09 on `develop`, reviewed by Opus and fixed 2026-12-21, 395 tests + e2e 11/11, checked in a browser; not pushed; **real Gemini not tried** |
| I-28 | Completed view: recap of finished tasks per day, week, month or custom range, daily pace chart, leaderboard, Copy recap, Reopen with Undo | `I-28-completed-view.md` | ✅ merged to `main` 2026-12-28 (pull request 2, `e37faaa`), 410 tests, checked in a browser; no migration; e2e not run; **awaiting the owner's review** |
| I-29 | Task search: ⌘K window over task titles and a per-project search page (migration `task_title_search_index`, `pg_trgm`) | `I-29-task-search.md` | ✅ merged to `main` 2026-12-30 after review fixes, 429 tests, checked in a browser; e2e not run; owner marked the task Done 2026-12-30 |

Notes:
- Google OAuth client configured locally (2026-10-01); T-18 built and tested with Google faked; a real consent test by the human is pending.
- Local development and tests use Postgres in Docker (`pnpm db:up`, docker-compose.yml); the full test suite runs in ~10 s.
- Deploys: production is the owner's own server (`https://tm.sava.af`); Coolify rebuilds it on every push to `main` (blueprint 13.5). An old Vercel project
  (`https://sava-tm.vercel.app`) still builds every push too; it is not production.

States: ⬜ pending · 🔄 in progress · ✅ done · ❌ blocked
