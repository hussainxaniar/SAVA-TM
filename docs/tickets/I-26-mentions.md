# I-26 · Mentions: @name in comments and task descriptions

**Sava TM task:** "Mentions: mention people in comments and descriptions (@name)" (SAVA TM, Features)
**Model:** A + I · **Blueprint:** new Section 18; Section 16 wording · **Branch:** `develop`
**State:** built and tested locally 2026-10-11 on `develop`, not pushed (the migration `mentions` runs on production with the next push of `main`). The owner said "Start working on planned tasks" after the plan listed this task with its schema change and the change of
the non-goal; that is taken as the OK for both (it was not answered separately).

## What the user gets

Typing "@" in a comment or a task description lists the space's members; picking one inserts a chip "@Name". The mentioned person gets a notification in
the bell ("Ada mentioned you in a comment on Write the brief") and, where they turned it on, a web push. A tap opens the task.

## Decisions

1. **A mention is a node, not text**: `{ type: "mention", attrs: { id: userId, label: name } }` inside the Tiptap JSON that comments and descriptions already
   store. No new table. The label is the name at writing time.
2. **One new notification type `MENTIONED`** with payload `{ in: "comment" | "description" }` (migration `mentions`: one enum value, additive).
3. **Who is notified**: every mentioned user who is a member of the task's space, involved in the task or not; never the writer. In a new comment a mentioned
   person gets `MENTIONED` instead of `COMMENTED`, never both. Editing a comment or saving a description notifies only people who were not mentioned in the
   previous version, so autosave does not repeat notifications. Creating a task with a description that mentions someone notifies them.
4. **Same transaction** as the write, like every other notification; web push follows through the existing outbox with no change to the dispatcher.
5. **MCP**: plain text in, so a mention is written `@[Name](user:<id>)` (ids from `list_members`) in `add_comment`, `create_task` and `update_task`; reading
   gives `@Name`.
6. **Not in scope**: mentions in documents and in titles, mentioning a group or "everyone", a "mentions" filter in the bell, changing a chip's label when the
   person is renamed, notifying when a mention is inside an already notified comment that is edited without adding anyone.

## Work split

| # | Part | Who |
| --- | --- | --- |
| 1 | Schema + migration, `src/lib/mentions.ts`, notifications (`MENTIONED`, `notifyMentions`), comment and task services, text converters, bell and push wording, tests | A (done) |
| 2 | Tiptap node and "@" menu frame (`rich-text/mention/mention.ts`), `filterMembers` (tested), chip style | A (done) |
| 3 | Member list UI and wiring into the comment box, comment edit, description (desktop and phone): `I-26a-mention-menu.md` | I (GLM 5.3 Flash) |
| 4 | Review, browser QA with two accounts, blueprint Section 18, records | A |

## Completion record (2026-10-11)

- **Models:** Architect (Opus 5.5): parts 1, 2 and 4. Implementer (GLM 5.3 Flash, one dispatch, `I-26a-mention-menu.md`): the member list and the wiring;
  accepted without changes.
- **Found in browser QA and fixed (both in the architect's part, neither caught by unit tests):**
  1. The task dialog stayed empty: the description editor has the "/" menu and now the "@" menu, and two suggestion plugins shared one plugin key. The "@"
     menu has its own key now.
  2. Sending a comment with a mention failed ("Something went wrong"): the editor's JSON was passed to the server action as it was, and a mention's attrs
     object is not a plain object. The comment box now sends plain JSON (as the description editor already did).
- **Checks:** `pnpm typecheck`, `pnpm lint`, `pnpm test` (40 files, 363 tests; 13 new), `pnpm e2e` 11/11.
- **Browser QA (two accounts, local):** Ada (desktop) typed "@" in the comment box: the list showed the members, "be" narrowed it to Ben, Escape closed the
  list and left the dialog open, Enter inserted the chip, Ctrl/Cmd+Enter sent it and the comment shows the chip. "@ben" + Tab in the description inserted a
  chip. Ben (emulated iPhone) saw both notifications ("mentioned you in a comment on …", "mentioned you in the description of …"), opened the task from one,
  mentioned Ada back by tapping her in the list (the keyboard focus stayed in the box) and Ada's bell showed it. No console errors.
- **Not verified:** a real phone with its on-screen keyboard (the list is placed above the caret when there is no room below, by the visual viewport; only
  emulated), the web push of a mention on a real device (the outbox test covers the text), editing a comment to add a mention in the browser (service test
  only), mentions written through MCP against the running server (converter and service tests only), the dark theme.
- **Known limits:** the list offers the writer too (mentioning yourself notifies nobody); the name search matches one word (typing a space closes the list);
  a chip keeps the name it was written with; a chip's label is not checked against the user's real name on the server.
