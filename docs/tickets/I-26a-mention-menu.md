# I-26a · The "@" member list and the editors that use it

**Sava TM task:** "Mentions: mention people in comments and descriptions (@name)"
**Model:** I (GLM 5.3 Flash) · **Plan:** `docs/tickets/I-26-mentions.md`

> **Do not open image files.** Don't browse `node_modules`. One file per Write; keep files under ~250 lines. Tabler icons only, theme tokens only (no hex),
> no new dependencies. Never touch `prisma/`, `src/server/`, `src/lib/`, `src/hooks/`, `src/components/ui/`, `src/app/globals.css`, `package.json`,
> `src/components/rich-text/mention/mention.ts`. Never run git commit / stash / checkout.

## Architect part (done, do not change)

- `Mention` from `@/components/rich-text/mention/mention` is a Tiptap node extension. Configure it with a **getter**:
  `Mention.configure({ members: () => membersRef.current })`. With members it opens the "@" menu; without the option it only renders stored mentions.
- The chip's look (`.rich-text .mention`) is already in `globals.css`.
- The menu's frame (position, width 260px, popover background, ring, scrolling, Escape, hiding when nobody matches) is done in `mention.ts`. It renders
  `MentionList` inside that frame and calls `ref.onKeyDown(event)` for every key while the menu is open.
- `Avatar` from `@/components/tasks/avatar-stack` draws a user's avatar (`<Avatar user={m} className="size-6 text-[10px]" />`).

## What to build

1. **Replace the body of `src/components/rich-text/mention/mention-list.tsx`** (keep the exports `MentionList`, `MentionListHandle` and the
   `forwardRef<MentionListHandle, SuggestionProps<UserLite>>` signature). Read `src/components/rich-text/slash/slash-menu.tsx` first and follow it:
   - State: the highlighted index; when the result list changes (`items.map((i) => i.id).join(",")`) it goes back to 0 (derive during render, as slash-menu does).
   - `onKeyDown`: with no items return `false`. `ArrowDown` / `ArrowUp` move with wrapping and return `true`; `Enter` or `Tab` call `command(items[index])`
     and return `true`; everything else `false`.
   - Render: `<div role="listbox" aria-label="Mention someone">` with one
     `<button type="button" role="option" aria-selected={i === index}>` per member: classes
     `flex h-9 w-full items-center gap-2 rounded-md px-2 text-left text-sm max-md:h-11` plus `bg-selected text-selected-foreground` when highlighted;
     content: the `Avatar` (24px) and the name (`min-w-0 flex-1 truncate`). `onClick={() => command(items[i])}`, `onMouseEnter={() => setIndex(i)}`.
     When the highlighted index changes, scroll that button into view (`scrollIntoView({ block: "nearest" })` on a ref, in an effect).
   - With no items render `null`.
2. **`src/components/task-dialog/comment-editor.tsx`**: new optional prop `members?: readonly UserLite[]`. Keep them in a ref that an effect updates
   (the file already does this for `onSubmit`), and add `Mention.configure({ members: () => membersRef.current })` to the extensions.
3. **`src/components/task-dialog/description-editor.tsx`**: the same new optional prop `members` and the same extension, added after `Placeholder`.
   Do not change anything else in this file (the autosave and the "See more" logic stay as they are).
4. **`src/components/task-dialog/activity.tsx`**: `ActivitySection` gets a new optional prop `members?: readonly UserLite[]` and passes it to both
   composer `CommentEditor`s and, through `CommentRow`, to the inline edit `CommentEditor`. `ReadOnlyBody` adds plain `Mention` (no options) to its extensions
   so stored mentions render.
5. **Pass the members down**: `src/components/task-dialog/task-dialog.tsx` (it has `members`): `<DescriptionEditor … members={members} />` and
   `<ActivitySection … members={members} />`. `src/components/mobile/task-body.tsx` (it has `members` too): the same two.

## Acceptance

- [x] Typing "@" in the comment box or in a task description opens the member list at the caret; typing letters filters it; ArrowDown / ArrowUp move;
      Enter, Tab or a click insert the chip "@Name" followed by a space; Escape closes the list and the task dialog stays open.
- [x] A sent comment shows the chip; editing that comment shows it too and the "@" menu works there.
- [x] Ctrl/Cmd+Enter still sends a comment; Enter with the list open picks a member and does not send or break the line.
- [x] `pnpm typecheck && pnpm lint && pnpm test` pass with no warnings.

## Completion record (2026-10-11)

GLM 5.3 Flash, one dispatch; all five parts done as written, accepted without changes to its files. The two bugs found in browser QA were in the
architect's part (see `I-26-mentions.md`).
