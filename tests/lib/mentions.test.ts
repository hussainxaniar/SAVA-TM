import { describe, expect, it } from "vitest";
import { mentionText, mentionedUserIds, newMentions } from "@/lib/mentions";

const m = (id: unknown, label = "N") => ({ type: "mention", attrs: { id, label } });
const doc = (...content: unknown[]) => ({ type: "doc", content: [{ type: "paragraph", content }, { type: "bulletList", content: [{ type: "listItem", content: [{ type: "paragraph", content: [m("deep")] }] }] }] });

describe("mentions", () => {
  it("finds every mentioned user once, at any depth, and ignores broken nodes", () => {
    expect(mentionedUserIds(doc(m("a"), { type: "text", text: "x" }, m("b"), m("a"), m(""), m(7)))).toEqual(["a", "b", "deep"]);
    expect(mentionedUserIds(null)).toEqual([]);
    expect(mentionedUserIds("text")).toEqual([]);
  });
  it("knows who an edit added", () => {
    expect(newMentions(doc(m("a")), doc(m("a"), m("b")))).toEqual(["b"]);
    expect(newMentions(null, doc(m("a")))).toEqual(["a", "deep"]);
    expect(newMentions(doc(m("a")), null)).toEqual([]);
  });
  it("reads as @label", () => {
    expect(mentionText({ label: " Ada " })).toBe("@Ada");
    expect(mentionText({})).toBe("@someone");
  });
});
