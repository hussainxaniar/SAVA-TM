/*
 * Section 18. A mention is an inline Tiptap node inside a comment or a task description:
 *   { type: "mention", attrs: { id: <user id>, label: <the name shown when it was written> } }
 * It renders as "@label". These helpers read mentions from the stored JSON; they run on the
 * server (who to notify) and in the browser.
 */

export const MENTION_NODE = "mention";

type Node = { type?: unknown; attrs?: { id?: unknown; label?: unknown } | null; content?: unknown };

/** The user ids mentioned anywhere in a Tiptap value, each once, in reading order. */
export function mentionedUserIds(doc: unknown): string[] {
  const out: string[] = [];
  const walk = (node: unknown) => {
    if (!node || typeof node !== "object") return;
    const n = node as Node;
    if (n.type === MENTION_NODE && typeof n.attrs?.id === "string" && n.attrs.id && !out.includes(n.attrs.id)) out.push(n.attrs.id);
    if (Array.isArray(n.content)) n.content.forEach(walk);
  };
  walk(doc);
  return out;
}

/** The users mentioned in `after` who were not mentioned in `before` (an edit notifies only them). */
export function newMentions(before: unknown, after: unknown): string[] {
  const had = new Set(mentionedUserIds(before));
  return mentionedUserIds(after).filter((id) => !had.has(id));
}

/** How a mention node reads as plain text. */
export function mentionText(attrs: { label?: unknown } | null | undefined): string {
  const label = typeof attrs?.label === "string" ? attrs.label.trim() : "";
  return `@${label || "someone"}`;
}

/** Plain-text form for API clients (MCP): `@[Ada Lovelace](user:<id>)`. */
export const MENTION_TEXT = /@\[([^\]\n]{1,80})\]\(user:([A-Za-z0-9_-]{1,64})\)/g;
