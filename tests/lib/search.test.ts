import { describe, expect, it } from "vitest";
import {
  groupProjectSearchTasks,
  projectSearchHref,
  scoreTitleMatch,
  splitTitleHighlights,
  tokenizeSearchQuery,
  type GroupableProjectSearchTask,
} from "@/lib/search";
import type { StatusDTO } from "@/server/services/types";

const statuses: StatusDTO[] = [
  { id: "s-todo", name: "To do", color: "#94A3B8", category: "TODO", position: "a0", icon: null },
  { id: "s-prog", name: "In progress", color: "#3B82F6", category: "ACTIVE", position: "a1", icon: null },
  { id: "s-done", name: "Done", color: "#22C55E", category: "DONE", position: "a2", icon: null },
];

const lists = [
  { id: "l-feat", name: "Features", icon: null },
  { id: "l-bugs", name: "Tests & Bugs", icon: "bug" },
];

function item(
  id: string,
  status: StatusDTO,
  homeListId: string,
  listName: string,
): GroupableProjectSearchTask {
  return { id, status, homeListId, listName, listIcon: null };
}

describe("tokenizeSearchQuery", () => {
  it("trims, lowercases, deduplicates and caps tokens", () => {
    expect(tokenizeSearchQuery("   ")).toEqual([]);
    expect(tokenizeSearchQuery("  Sales   Return  sales  ")).toEqual(["sales", "return"]);
    expect(tokenizeSearchQuery("a b c d e f g h i j")).toHaveLength(8);
  });
});

describe("scoreTitleMatch", () => {
  it("ranks exact > prefix > word boundary > mid-word substring", () => {
    const exact = scoreTitleMatch("return", "return");
    const prefix = scoreTitleMatch("Return flow for suppliers", "return");
    const wordBoundary = scoreTitleMatch("Sale return billing", "return");
    const midWord = scoreTitleMatch("Unreturned item count", "return");

    expect(exact).toBeGreaterThan(prefix);
    expect(prefix).toBeGreaterThan(wordBoundary);
    expect(wordBoundary).toBeGreaterThan(midWord);
  });
});

describe("splitTitleHighlights", () => {
  it("highlights case-insensitive single and multi-word matches safely", () => {
    expect(splitTitleHighlights("Sale returns: refund", "return")).toEqual([
      { text: "Sale ", match: false },
      { text: "return", match: true },
      { text: "s: refund", match: false },
    ]);

    expect(splitTitleHighlights("Fix VAT (10%) on return", "(10%) return")).toEqual([
      { text: "Fix VAT ", match: false },
      { text: "(10%)", match: true },
      { text: " on ", match: false },
      { text: "return", match: true },
    ]);

    expect(splitTitleHighlights("Plain title", "")).toEqual([{ text: "Plain title", match: false }]);
  });
});

describe("groupProjectSearchTasks", () => {
  const tasks = [
    item("t1", statuses[1], "l-feat", "Features"),
    item("t2", statuses[0], "l-bugs", "Tests & Bugs"),
    item("t3", statuses[0], "l-feat", "Features"),
  ];

  it("groups by status in project status order and omits empty statuses", () => {
    const groups = groupProjectSearchTasks(tasks, statuses, lists, "status");
    expect(groups.map((g) => [g.label, g.tasks.map((t) => t.id)])).toEqual([
      ["To do", ["t2", "t3"]],
      ["In progress", ["t1"]],
    ]);
  });

  it("groups by list in project list order", () => {
    const groups = groupProjectSearchTasks(tasks, statuses, lists, "list");
    expect(groups.map((g) => [g.label, g.tasks.map((t) => t.id)])).toEqual([
      ["Features", ["t1", "t3"]],
      ["Tests & Bugs", ["t2"]],
    ]);
  });

  it("keeps a single flat relevance group when groupBy is none", () => {
    const groups = groupProjectSearchTasks(tasks, statuses, lists, "none");
    expect(groups).toHaveLength(1);
    expect(groups[0].tasks.map((t) => t.id)).toEqual(["t1", "t2", "t3"]);
  });
});

describe("projectSearchHref", () => {
  it("encodes query, completed and list filters cleanly", () => {
    expect(projectSearchHref("sp1", "pr1", "sales return")).toBe(
      "/s/sp1/p/pr1/search?q=sales+return",
    );
    expect(
      projectSearchHref("sp1", "pr1", "return", { includeCompleted: true, listId: "l1" }),
    ).toBe("/s/sp1/p/pr1/search?q=return&completed=1&list=l1");
  });
});
