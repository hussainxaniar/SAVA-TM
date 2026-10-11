import { Node, ReactRenderer, mergeAttributes } from "@tiptap/react";
import Suggestion, { SuggestionPluginKey, type SuggestionKeyDownProps, type SuggestionProps } from "@tiptap/suggestion";
import { filterMembers } from "@/lib/mention-items";
import { MENTION_NODE, mentionText } from "@/lib/mentions";
import type { UserLite } from "@/server/services/types";
import { MentionList, type MentionListHandle } from "./mention-list";

/*
 * Mentions (Section 18). The node: an inline atom `mention { id, label }` shown as a chip "@label"
 * (class `mention`, styled in globals.css). The menu: typing "@" at the start of a line or after a
 * space opens the list of the space's members at the caret; more typing filters by name (one word); Enter, Tab
 * or a click inserts the chip and a space; Escape closes only the menu (not an enclosing dialog).
 *
 * Options: `members` is a getter, because an editor's extensions are fixed when it mounts while the
 * member list arrives as a prop. Without members (the read-only comment body) there is no menu, and
 * stored mentions still render.
 */

export type MentionOptions = { members: () => readonly UserLite[] };

/*
 * The description editor also has the "/" menu, and two suggestion plugins in one editor need
 * different keys (ProseMirror refuses the second one otherwise). The key class lives in
 * prosemirror-state, which is not a direct dependency, so it is taken from the default key.
 */
const MentionPluginKey = new (SuggestionPluginKey.constructor as new (name: string) => typeof SuggestionPluginKey)("mentionSuggestion");

const MENU_MAX_HEIGHT = 280;
const MENU_WIDTH = 260;
const GAP = 6;

type Dismissed = { from: number | null };

/** The floating list: a body-level element under the caret, above it when there is no room (a phone's keyboard). */
function renderMenu(dismissed: Dismissed) {
  let component: ReactRenderer<MentionListHandle, SuggestionProps<UserLite>> | null = null;
  let container: HTMLDivElement | null = null;
  let latest: SuggestionProps<UserLite> | null = null;
  let stopEscape: (() => void) | null = null;

  const place = (props: SuggestionProps<UserLite>) => {
    if (container) container.style.display = props.items.length ? "" : "none"; // nobody matches: no empty box
    const rect = props.clientRect?.();
    if (!rect || !container) return;
    // The visual viewport ends where an on-screen keyboard begins.
    const viewport = window.visualViewport;
    const top = viewport?.offsetTop ?? 0;
    const height = viewport?.height ?? window.innerHeight;
    const below = top + height - rect.bottom - GAP - 8;
    const above = rect.top - top - GAP - 8;
    const useAbove = below < Math.min(MENU_MAX_HEIGHT, 160) && above > below;
    container.style.maxHeight = `${Math.max(96, Math.min(MENU_MAX_HEIGHT, useAbove ? above : below))}px`;
    container.style.left = `${Math.max(8, Math.min(rect.left, window.innerWidth - MENU_WIDTH - 8))}px`;
    container.style.top = useAbove ? "" : `${rect.bottom + GAP}px`;
    container.style.bottom = useAbove ? `${window.innerHeight - rect.top + GAP}px` : "";
  };

  return {
    onStart(props: SuggestionProps<UserLite>) {
      component = new ReactRenderer(MentionList, { props, editor: props.editor });
      container = document.createElement("div");
      container.className = "fixed z-[70] overflow-y-auto rounded-lg bg-popover p-1 text-popover-foreground shadow-md ring-1 ring-foreground/10";
      container.style.width = `${MENU_WIDTH}px`;
      // A tap in the menu must not blur the editor (the keyboard would close) nor reach the dialog behind.
      container.addEventListener("pointerdown", (e) => e.preventDefault());
      container.appendChild(component.element);
      document.body.appendChild(container);
      place(props);
      latest = props;
      // As in the "/" menu: Escape is caught before an enclosing dialog sees it and closes only the menu.
      const onEscape = (e: KeyboardEvent) => {
        if (e.key !== "Escape" || !latest) return;
        e.preventDefault();
        e.stopPropagation();
        dismissed.from = latest.range.from;
        latest.editor.view.dispatch(latest.editor.state.tr);
      };
      window.addEventListener("keydown", onEscape, true);
      stopEscape = () => window.removeEventListener("keydown", onEscape, true);
    },
    onUpdate(props: SuggestionProps<UserLite>) {
      latest = props;
      component?.updateProps(props);
      place(props);
    },
    onKeyDown({ event }: SuggestionKeyDownProps) {
      return component?.ref?.onKeyDown(event) ?? false;
    },
    onExit() {
      stopEscape?.();
      stopEscape = null;
      latest = null;
      container?.remove();
      component?.destroy();
      container = null;
      component = null;
    },
  };
}

export const Mention = Node.create<MentionOptions>({
  name: MENTION_NODE,
  group: "inline",
  inline: true,
  atom: true,
  selectable: false,

  addOptions() {
    return { members: () => [] };
  },

  addAttributes() {
    return {
      id: {
        default: null,
        parseHTML: (el) => el.getAttribute("data-user-id"),
        renderHTML: (attrs) => ({ "data-user-id": attrs.id as string }),
      },
      label: {
        default: null,
        parseHTML: (el) => el.getAttribute("data-label"),
        renderHTML: (attrs) => ({ "data-label": attrs.label as string }),
      },
    };
  },

  parseHTML() {
    return [{ tag: "span[data-mention]" }];
  },

  renderHTML({ node, HTMLAttributes }) {
    return ["span", mergeAttributes({ "data-mention": "", class: "mention" }, HTMLAttributes), mentionText(node.attrs)];
  },

  renderText({ node }) {
    return mentionText(node.attrs);
  },

  addProseMirrorPlugins() {
    const { members } = this.options;
    const dismissed: Dismissed = { from: null };
    this.editor.on("transaction", ({ editor }) => {
      if (dismissed.from === null) return;
      const at = dismissed.from;
      if (at >= editor.state.doc.content.size || editor.state.doc.textBetween(at, at + 1, "\n", "\n") !== "@") dismissed.from = null;
    });
    return [
      Suggestion<UserLite, UserLite>({
        pluginKey: MentionPluginKey,
        editor: this.editor,
        char: "@",
        allow: ({ state, range }) =>
          members().length > 0 && range.from !== dismissed.from && !state.doc.resolve(range.from).parent.type.spec.code,
        items: ({ query }) => filterMembers(members(), query),
        command: ({ editor, range, props }) => {
          editor
            .chain()
            .focus()
            .insertContentAt(range, [
              { type: MENTION_NODE, attrs: { id: props.id, label: props.name } },
              { type: "text", text: " " },
            ])
            .run();
        },
        render: () => renderMenu(dismissed),
      }),
    ];
  },
});
