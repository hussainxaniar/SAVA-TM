import { describe, expect, it } from "vitest";
import {
  buildDailyPace,
  buildLeaderboard,
  formatRecapMarkdown,
  groupCompletedTasks,
  nestCompletedRows,
  paceBarHeight,
  parseLocalDateKey,
  resolveCompletedRange,
  stepCompletedAnchor,
  toLocalDateKey,
  type CompletedTaskLike,
} from "@/lib/completed";
import type { UserLite } from "@/server/services/types";

const u1: UserLite = { id: "u1", name: "Hussain Xaniar", image: null };
const u2: UserLite = { id: "u2", name: "MAHDI", image: null };
const u3: UserLite = { id: "u3", name: "hassan arsalan", image: null };

function makeTask(
  id: string,
  completedAt: Date,
  over: Partial<CompletedTaskLike> = {},
): CompletedTaskLike {
  return {
    id,
    title: `Task ${id}`,
    completedAt: completedAt.toISOString(),
    assignees: [u1],
    creditedTo: over.assignees ?? [u1],
    parentId: null,
    parentTitle: null,
    projectId: "p1",
    projectName: "Sava ERP",
    projectColor: "#2563EB",
    listName: "Features",
    ...over,
  };
}

describe("resolveCompletedRange", () => {
  // Monday Dec 28, 2026
  const now = new Date(2026, 11, 28, 11, 0);

  it("resolves Monday-first weeks and previous week comparison", () => {
    const r = resolveCompletedRange("week", now, { now });
    expect(toLocalDateKey(r.from)).toBe("2026-12-28");
    expect(toLocalDateKey(r.to)).toBe("2027-01-03");
    expect(toLocalDateKey(r.prevFrom)).toBe("2026-12-21");
    expect(toLocalDateKey(r.prevTo)).toBe("2026-12-27");
    expect(r.periodLabel).toBe("This week");
    expect(r.canStepForward).toBe(false);
  });

  it("gives Today a 7-day rolling pace window ending on the anchor day", () => {
    const r = resolveCompletedRange("today", now, { now });
    expect(toLocalDateKey(r.from)).toBe("2026-12-28");
    expect(toLocalDateKey(r.to)).toBe("2026-12-28");
    expect(toLocalDateKey(r.paceFrom)).toBe("2026-12-22");
    expect(toLocalDateKey(r.paceTo)).toBe("2026-12-28");
    expect(r.periodLabel).toBe("Today");
  });

  it("steps anchors cleanly across presets", () => {
    expect(toLocalDateKey(stepCompletedAnchor("week", now, -1))).toBe("2026-12-21");
    expect(toLocalDateKey(stepCompletedAnchor("today", now, -1))).toBe("2026-12-27");
    expect(toLocalDateKey(stepCompletedAnchor("month", now, -1))).toBe("2026-11-28");
    expect(toLocalDateKey(parseLocalDateKey("2026-12-28")!)).toBe("2026-12-28");
    expect(parseLocalDateKey("not-a-date")).toBeNull();
  });
});

describe("buildDailyPace", () => {
  it("computes 7 daily buckets, average, peak days and positive delta", () => {
    const from = new Date(2026, 11, 22, 0, 0);
    const to = new Date(2026, 11, 28, 23, 59);
    const samples = [
      new Date(2026, 11, 22, 10, 0),
      new Date(2026, 11, 23, 10, 0),
      new Date(2026, 11, 25, 10, 0),
      new Date(2026, 11, 26, 10, 0),
      new Date(2026, 11, 26, 12, 0),
      new Date(2026, 11, 26, 15, 0),
      new Date(2026, 11, 27, 9, 0),
      new Date(2026, 11, 27, 11, 0),
      new Date(2026, 11, 27, 14, 0),
      new Date(2026, 11, 27, 18, 0),
      new Date(2026, 11, 28, 8, 0),
      new Date(2026, 11, 28, 9, 0),
      new Date(2026, 11, 28, 10, 0),
      new Date(2026, 11, 28, 11, 0),
    ].map((d) => ({ completedAt: d.toISOString() }));

    const pace = buildDailyPace({
      periodTotal: 14,
      previousTotal: 11,
      comparisonLabel: "vs last week",
      paceFrom: from,
      paceTo: to,
      samples,
      highlightDay: new Date(2026, 11, 28, 11, 0),
      now: new Date(2026, 11, 28, 11, 0),
    });

    expect(pace.buckets.map((b) => b.count)).toEqual([1, 1, 0, 1, 3, 4, 4]);
    expect(pace.buckets[6].highlight).toBe(true);
    expect(pace.avgPerDay).toBe(2);
    expect(pace.peakCount).toBe(4);
    expect(pace.peakLabels).toEqual(["Sun", "Mon"]);
    expect(pace.deltaPct).toBe(27);
    expect(pace.deltaLabel).toBe("+27% vs last week");
    expect(pace.deltaPositive).toBe(true);
  });

  it("averages the charted days, leaving out days still to come", () => {
    const now = new Date(2026, 11, 30, 11, 0); // Wednesday of a Monday to Sunday week
    const day = (d: number) => ({ completedAt: new Date(2026, 11, d, 9, 0).toISOString() });
    const base = { previousTotal: 0, comparisonLabel: "", now };
    const week = buildDailyPace({
      ...base,
      periodTotal: 6,
      paceFrom: new Date(2026, 11, 28),
      paceTo: new Date(2027, 0, 3, 23, 59),
      samples: [28, 28, 29, 29, 30, 30].map(day),
    });
    expect(week.avgPerDay).toBe(2); // 6 over 3 days, not 7

    // Today: the total is one day, the chart (and its average) covers seven.
    const today = buildDailyPace({
      ...base,
      periodTotal: 4,
      paceFrom: new Date(2026, 11, 24),
      paceTo: new Date(2026, 11, 30, 23, 59),
      samples: [26, 26, 26, 30, 30, 30, 30].map(day),
    });
    expect(today.avgPerDay).toBe(1);
  });

  it("shows a month as one bar per day, labelling some and fading days to come", () => {
    const now = new Date(2026, 11, 28, 11, 0);
    const pace = buildDailyPace({
      periodTotal: 3,
      previousTotal: 0,
      comparisonLabel: "vs last month",
      paceFrom: new Date(2026, 11, 1),
      paceTo: new Date(2026, 11, 31, 23, 59),
      samples: [2, 2, 28].map((d) => ({ completedAt: new Date(2026, 11, d, 10, 0).toISOString() })),
      highlightDay: now,
      now,
    });
    expect(pace.buckets).toHaveLength(31);
    expect(pace.weekly).toBe(false);
    expect(pace.peakLabels).toEqual(["Dec 2"]);
    // 29 gives way to today's label right beside it.
    expect(pace.buckets.map((b) => b.label).filter(Boolean)).toEqual(["1", "8", "15", "22", "28"]);
    expect(pace.buckets.filter((b) => b.future).map((b) => b.key)).toEqual(["2026-12-29", "2026-12-30", "2026-12-31"]);
  });

  it("buckets ranges longer than a month into 7-day bars", () => {
    const from = new Date(2026, 11, 1, 0, 0);
    const to = new Date(2027, 0, 1, 23, 59);
    const pace = buildDailyPace({
      periodTotal: 2,
      previousTotal: 0,
      comparisonLabel: "vs last month",
      paceFrom: from,
      paceTo: to,
      samples: [
        { completedAt: new Date(2026, 11, 2, 10, 0).toISOString() },
        { completedAt: new Date(2026, 11, 20, 10, 0).toISOString() },
      ],
      highlightDay: new Date(2026, 11, 20, 10, 0),
    });

    expect(pace.buckets).toHaveLength(5);
    expect(pace.buckets[0].count).toBe(1);
    expect(pace.buckets[2].count).toBe(1);
    expect(pace.buckets[2].highlight).toBe(true);
    expect(pace.weekly).toBe(true);
    expect(pace.peakLabels).toEqual(["Dec 1 – Dec 7", "Dec 15 – Dec 21"]);
  });
});

describe("paceBarHeight", () => {
  it("keeps small counts apart next to a big one", () => {
    expect([0, 1, 5, 12, 58].map((n) => paceBarHeight(n, 58, 62))).toEqual([4, 7, 11, 18, 62]);
    expect(paceBarHeight(0, 0, 62)).toBe(4);
  });
});

describe("buildLeaderboard", () => {
  it("ranks members by credited tasks, with shares of all completed tasks", () => {
    const tasks = [
      makeTask("1", new Date(), { assignees: [u1] }),
      makeTask("2", new Date(), { assignees: [u1] }),
      makeTask("3", new Date(), { assignees: [u1, u2] }),
      makeTask("4", new Date(), { assignees: [u2] }),
      makeTask("5", new Date(), { assignees: [] }),
    ];

    const lb = buildLeaderboard(tasks, [u1, u2, u3]);
    expect(lb.entries.map((e) => [e.rank, e.user.id, e.count, e.barPct])).toEqual([
      [1, "u1", 3, 100],
      [2, "u2", 2, 67],
    ]);
    expect(lb.entries.map((e) => e.sharePct)).toEqual([60, 40]); // of 5 tasks, one credited to nobody
    expect(lb.uncreditedCount).toBe(1);
  });
});

describe("nestCompletedRows", () => {
  const at = new Date(2026, 11, 28, 10, 0);
  const sub = (id: string, parentId: string) => makeTask(id, at, { parentId, parentTitle: "Parent" });
  // "x" belongs to a parent that isn't in this group; "b1" sits two levels down.
  const tasks = [sub("a", "p"), sub("x", "elsewhere"), sub("b1", "b"), makeTask("p", at), sub("b", "p")];
  const shape = (expanded?: Set<string>) =>
    nestCompletedRows(tasks, expanded).map((r) => [r.task.id, r.depth, r.nestedCount]);

  it("hides subtasks under a collapsed parent but counts them at every depth", () => {
    expect(shape(new Set())).toEqual([["x", 0, 0], ["p", 0, 3]]);
    expect(shape(new Set(["b"]))).toEqual([["x", 0, 0], ["p", 0, 3]]);
  });

  it("shows them under the parent when expanded, and everything without a set", () => {
    expect(shape(new Set(["p"]))).toEqual([["x", 0, 0], ["p", 0, 3], ["a", 1, 0], ["b", 1, 1]]);
    expect(shape()).toEqual([["x", 0, 0], ["p", 0, 3], ["a", 1, 0], ["b", 1, 1], ["b1", 2, 0]]);
  });

  it("indents subtasks in the recap", () => {
    const [group] = groupCompletedTasks(tasks, "project", at);
    const md = formatRecapMarkdown({ spaceName: "S", rangeLabel: "R", groups: [group], total: 5 });
    expect(md).toMatch(/\n- \[x\] Task p .*\n {2}- \[x\] Task a .*\n {2}- \[x\] Task b .*\n {4}- \[x\] Task b1 /);
  });
});

describe("groupCompletedTasks and formatRecapMarkdown", () => {
  const now = new Date(2026, 11, 28, 12, 0);
  const tasks = [
    makeTask("a", new Date(2026, 11, 28, 10, 0), { projectId: "p2", projectName: "SAVA TM", assignees: [u1] }),
    makeTask("b", new Date(2026, 11, 27, 16, 0), { projectId: "p1", projectName: "Sava ERP", assignees: [u2] }),
    makeTask("c", new Date(2026, 11, 28, 9, 0), { projectId: "p1", projectName: "Sava ERP", assignees: [u1] }),
  ];

  it("groups by day newest first with Today and Yesterday labels", () => {
    const groups = groupCompletedTasks(tasks, "day", now);
    expect(groups.map((g) => [g.isToday, g.tasks.map((t) => t.id)])).toEqual([
      [true, ["a", "c"]],
      [false, ["b"]],
    ]);
    expect(groups[0].label).toContain("Today");
    expect(groups[1].label).toContain("Yesterday");
  });

  it("groups by project and formats a Markdown recap", () => {
    const groups = groupCompletedTasks(tasks, "project", now);
    expect(groups.map((g) => [g.label, g.tasks.length])).toEqual([
      ["Sava ERP", 2],
      ["SAVA TM", 1],
    ]);
    const md = formatRecapMarkdown({
      spaceName: "Sava Team",
      rangeLabel: "Dec 22 – Dec 28, 2026",
      groups,
      total: 3,
    });
    expect(md).toContain("## Sava Team — Completed (Dec 22 – Dec 28, 2026)");
    expect(md).toContain("- [x] Task a (SAVA TM / Features) — Hussain Xaniar");
  });
});
