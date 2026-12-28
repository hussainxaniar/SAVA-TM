import {
  addDays,
  addMonths,
  addWeeks,
  differenceInCalendarDays,
  eachDayOfInterval,
  endOfDay,
  endOfMonth,
  endOfWeek,
  format,
  isSameMonth,
  isSameWeek,
  isToday,
  isYesterday,
  startOfDay,
  startOfMonth,
  startOfWeek,
  subDays,
  subMonths,
  subWeeks,
} from "date-fns";
import type { TaskRowDTO, UserLite } from "@/server/services/types";

/*
 * Pure helpers for the Completed view: period math, Daily Pace buckets, Team Leaderboard
 * rankings, task grouping (Day / Project / Assignee) and Markdown recap export. No React or DB.
 */

export type CompletedPeriod = "today" | "week" | "month" | "custom";
export type CompletedGroupBy = "day" | "project" | "assignee";

export type CompletedTaskLike = Pick<
  TaskRowDTO,
  "id" | "title" | "completedAt" | "assignees" | "parentId" | "parentTitle"
> & {
  projectId: string;
  projectName: string;
  projectColor: string;
  listName: string;
  /** Who the completion counts for: assignees, else the parent's, else whoever completed it. */
  creditedTo: UserLite[];
};

export type CompletedSample = {
  completedAt: string;
  projectId: string;
  creditedIds: string[];
};

export type ResolvedCompletedRange = {
  period: CompletedPeriod;
  from: Date;
  to: Date;
  prevFrom: Date;
  prevTo: Date;
  paceFrom: Date;
  paceTo: Date;
  rangeLabel: string;
  periodLabel: string;
  comparisonLabel: string;
  canStepForward: boolean;
};

/** Format a local Date as YYYY-MM-DD for <input type="date"> and stable day keys. */
export function toLocalDateKey(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

/** Parse a YYYY-MM-DD string into a local Date at 00:00, or null if invalid. */
export function parseLocalDateKey(value: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]) - 1;
  const day = Number(m[3]);
  const d = new Date(year, month, day);
  if (d.getFullYear() !== year || d.getMonth() !== month || d.getDate() !== day) return null;
  return d;
}

/**
 * Resolves a period preset + anchor date into concrete [from, to], comparison [prevFrom, prevTo],
 * and pace chart [paceFrom, paceTo] intervals. Weeks start on Monday (matching the Calendar view).
 */
export function resolveCompletedRange(
  period: CompletedPeriod,
  anchor: Date,
  opts: { now?: Date; customFrom?: Date; customTo?: Date } = {},
): ResolvedCompletedRange {
  const now = opts.now ?? new Date();
  const todayEnd = endOfDay(now);

  if (period === "today") {
    const from = startOfDay(anchor);
    const to = endOfDay(anchor);
    const prev = subDays(anchor, 1);
    const sameDay = toLocalDateKey(anchor) === toLocalDateKey(now);
    const yest = toLocalDateKey(anchor) === toLocalDateKey(subDays(now, 1));
    return {
      period,
      from,
      to,
      prevFrom: startOfDay(prev),
      prevTo: endOfDay(prev),
      // Show a 7-day rolling pace ending on the selected day so the chart always has context.
      paceFrom: startOfDay(subDays(anchor, 6)),
      paceTo: to,
      rangeLabel: format(anchor, "EEE, MMM d, yyyy"),
      periodLabel: sameDay ? "Today" : yest ? "Yesterday" : format(anchor, "MMM d"),
      comparisonLabel: "vs previous day",
      canStepForward: to.getTime() < todayEnd.getTime(),
    };
  }

  if (period === "month") {
    const from = startOfMonth(anchor);
    const to = endOfMonth(anchor);
    const prev = subMonths(anchor, 1);
    const current = isSameMonth(anchor, now);
    return {
      period,
      from,
      to,
      prevFrom: startOfMonth(prev),
      prevTo: endOfMonth(prev),
      paceFrom: from,
      paceTo: to,
      rangeLabel: format(anchor, "MMMM yyyy"),
      periodLabel: current ? "This month" : format(anchor, "MMM yyyy"),
      comparisonLabel: "vs last month",
      canStepForward: to.getTime() < endOfMonth(now).getTime(),
    };
  }

  if (period === "custom" && opts.customFrom && opts.customTo) {
    const [rawStart, rawEnd] =
      opts.customFrom.getTime() <= opts.customTo.getTime()
        ? [opts.customFrom, opts.customTo]
        : [opts.customTo, opts.customFrom];
    const from = startOfDay(rawStart);
    const to = endOfDay(rawEnd);
    const spanDays = Math.max(1, differenceInCalendarDays(to, from) + 1);
    const prevTo = endOfDay(subDays(from, 1));
    const prevFrom = startOfDay(subDays(from, spanDays));
    return {
      period,
      from,
      to,
      prevFrom,
      prevTo,
      paceFrom: from,
      paceTo: to,
      rangeLabel: formatRangeSpan(from, to),
      periodLabel: `${spanDays}d range`,
      comparisonLabel: "vs prior period",
      canStepForward: to.getTime() < todayEnd.getTime(),
    };
  }

  // Default: week (Monday – Sunday)
  const from = startOfWeek(anchor, { weekStartsOn: 1 });
  const to = endOfWeek(anchor, { weekStartsOn: 1 });
  const prev = subWeeks(anchor, 1);
  const current = isSameWeek(anchor, now, { weekStartsOn: 1 });
  return {
    period: "week",
    from,
    to,
    prevFrom: startOfWeek(prev, { weekStartsOn: 1 }),
    prevTo: endOfWeek(prev, { weekStartsOn: 1 }),
    paceFrom: from,
    paceTo: to,
    rangeLabel: formatRangeSpan(from, to),
    periodLabel: current ? "This week" : format(from, "MMM d"),
    comparisonLabel: "vs last week",
    canStepForward: to.getTime() < endOfWeek(now, { weekStartsOn: 1 }).getTime(),
  };
}

function formatRangeSpan(from: Date, to: Date): string {
  if (toLocalDateKey(from) === toLocalDateKey(to)) {
    return format(from, "MMM d, yyyy");
  }
  if (from.getFullYear() === to.getFullYear()) {
    return `${format(from, "MMM d")} – ${format(to, "MMM d, yyyy")}`;
  }
  return `${format(from, "MMM d, yyyy")} – ${format(to, "MMM d, yyyy")}`;
}

/** Shifts the anchor forward or backward by one period unit (or custom span length). */
export function stepCompletedAnchor(
  period: CompletedPeriod,
  anchor: Date,
  direction: -1 | 1,
  customSpanDays = 7,
): Date {
  if (period === "today") return direction === 1 ? addDays(anchor, 1) : subDays(anchor, 1);
  if (period === "month") return direction === 1 ? addMonths(anchor, 1) : subMonths(anchor, 1);
  if (period === "custom") {
    return direction === 1 ? addDays(anchor, customSpanDays) : subDays(anchor, customSpanDays);
  }
  return direction === 1 ? addWeeks(anchor, 1) : subWeeks(anchor, 1);
}

// ---------- Daily Pace ----------

export type PaceBucket = {
  key: string;
  /** Under the bar; empty where the bars are too close together to label each one. */
  label: string;
  /** The day or span in full, for the label shown on hover. */
  dateLabel: string;
  count: number;
  highlight: boolean;
  /** Starts after today: drawn faded and without its 0. */
  future: boolean;
};

/** One bar per day up to this many days (a full month), 7-day bars above it. */
const MAX_DAILY_BARS = 31;
/** With more bars than this only about one in seven is labelled. */
export const MAX_WIDE_BARS = 14;

export type DailyPaceSummary = {
  buckets: PaceBucket[];
  maxCount: number;
  avgPerDay: number;
  peakCount: number;
  /** "Thu & Mon", "Dec 8", or a 7-day span ("Dec 8 – Dec 14") when `weekly`. */
  peakLabels: string[];
  weekly: boolean;
  deltaPct: number | null;
  deltaLabel: string | null;
  deltaPositive: boolean;
};

/**
 * Builds the vertical bar chart buckets and summary stats (average/day, peak day, delta %).
 * Ranges up to a month render one bar per day; longer ranges group into 7-day bars so the
 * chart stays legible.
 */
export function buildDailyPace(opts: {
  periodTotal: number;
  previousTotal: number;
  comparisonLabel: string;
  paceFrom: Date;
  paceTo: Date;
  samples: readonly { completedAt: string }[];
  highlightDay?: Date;
  now?: Date;
}): DailyPaceSummary {
  const {
    periodTotal,
    previousTotal,
    comparisonLabel,
    paceFrom,
    paceTo,
    samples,
    highlightDay = new Date(),
    now = new Date(),
  } = opts;

  const days = eachDayOfInterval({ start: startOfDay(paceFrom), end: startOfDay(paceTo) });
  const countsByDay = new Map<string, number>();
  for (const s of samples) {
    const d = new Date(s.completedAt);
    if (Number.isNaN(d.getTime())) continue;
    const key = toLocalDateKey(d);
    countsByDay.set(key, (countsByDay.get(key) ?? 0) + 1);
  }

  const highlightKey = toLocalDateKey(highlightDay);
  const weekly = days.length > MAX_DAILY_BARS;
  let buckets: (PaceBucket & { peakLabel: string })[];

  if (!weekly) {
    buckets = days.map((day) => {
      const key = toLocalDateKey(day);
      const count = countsByDay.get(key) ?? 0;
      return {
        key,
        label: days.length <= 7 ? format(day, "EEE") : format(day, "d"),
        dateLabel: format(day, "EEE, MMM d"),
        count,
        highlight: key === highlightKey,
        future: day.getTime() > now.getTime(),
        peakLabel: days.length <= 7 ? format(day, "EEE") : format(day, "MMM d"),
      };
    });
  } else {
    // Group into 7-day buckets for long Custom ranges.
    buckets = [];
    for (let i = 0; i < days.length; i += 7) {
      const slice = days.slice(i, i + 7);
      const first = slice[0];
      const last = slice[slice.length - 1];
      let count = 0;
      let containsHighlight = false;
      for (const d of slice) {
        const key = toLocalDateKey(d);
        count += countsByDay.get(key) ?? 0;
        if (key === highlightKey) containsHighlight = true;
      }
      buckets.push({
        key: toLocalDateKey(first),
        label: format(first, "MMM d"),
        dateLabel: `${format(first, "MMM d")} – ${format(last, "MMM d")}`,
        count,
        highlight: containsHighlight,
        future: first.getTime() > now.getTime(),
        peakLabel: `${format(first, "MMM d")} – ${format(last, "MMM d")}`,
      });
    }
  }

  // Close bars: label the 1st, 8th, 15th… and the highlighted one, dropping any label it would touch.
  if (buckets.length > MAX_WIDE_BARS) {
    const step = weekly ? Math.ceil(buckets.length / 6) : 7;
    const marked = buckets.findIndex((b) => b.highlight);
    const reach = weekly ? step - 1 : 1;
    buckets = buckets.map((b, i) => {
      const show = i === marked || (i % step === 0 && (marked === -1 || Math.abs(i - marked) > reach));
      return show ? b : { ...b, label: "" };
    });
  }

  const maxCount = Math.max(0, ...buckets.map((b) => b.count));
  const peakBuckets = maxCount > 0 ? buckets.filter((b) => b.count === maxCount) : [];
  const peakLabels = peakBuckets.slice(0, 2).map((b) => b.peakLabel);

  // The average describes the bars on screen, over the days that have happened so far.
  const charted = days.reduce((sum, day) => sum + (countsByDay.get(toLocalDateKey(day)) ?? 0), 0);
  const elapsedDays = Math.max(1, days.filter((day) => day.getTime() <= now.getTime()).length);
  const avgPerDay = Math.round((charted / elapsedDays) * 10) / 10;

  let deltaPct: number | null = null;
  let deltaLabel: string | null = null;
  let deltaPositive = false;

  if (previousTotal > 0) {
    deltaPct = Math.round(((periodTotal - previousTotal) / previousTotal) * 100);
    const sign = deltaPct > 0 ? "+" : "";
    deltaLabel = `${sign}${deltaPct}% ${comparisonLabel}`;
    deltaPositive = deltaPct >= 0;
  } else if (periodTotal > 0) {
    deltaPct = 100;
    deltaLabel = `+${periodTotal} ${comparisonLabel}`;
    deltaPositive = true;
  }

  return {
    buckets,
    maxCount,
    avgPerDay,
    peakCount: maxCount,
    peakLabels,
    weekly,
    deltaPct,
    deltaLabel,
    deltaPositive,
  };
}

const EMPTY_BAR_PX = 4;

/**
 * Height of a bar's fill. Every task adds the same height, starting just above the stub an empty
 * bar shows, so a small count beside a big one stays visible and still differs from its neighbours.
 */
export function paceBarHeight(count: number, maxCount: number, trackPx: number): number {
  if (count <= 0 || maxCount <= 0) return EMPTY_BAR_PX;
  const base = EMPTY_BAR_PX + 2;
  return Math.round(base + (count / maxCount) * (trackPx - base));
}

// ---------- Leaderboard ----------

export type LeaderboardEntry = {
  user: UserLite;
  rank: number;
  count: number;
  sharePct: number;
  barPct: number;
};

export type LeaderboardSummary = {
  entries: LeaderboardEntry[];
  /** Tasks that count for nobody (no assignee, and no record of who completed them). */
  uncreditedCount: number;
};

/**
 * Ranks space members by the completed tasks that count for them (`creditedTo`) in the current
 * filtered set. A task credited to several people counts for each, so shares are of all credits,
 * not of all tasks: they add up to 100% (give or take rounding).
 */
export function buildLeaderboard(
  tasks: readonly Pick<CompletedTaskLike, "creditedTo">[],
  members: readonly UserLite[],
): LeaderboardSummary {
  const counts = new Map<string, { user: UserLite; count: number }>();
  for (const m of members) counts.set(m.id, { user: m, count: 0 });

  let uncreditedCount = 0;

  for (const task of tasks) {
    if (task.creditedTo.length === 0) {
      uncreditedCount++;
      continue;
    }
    for (const user of task.creditedTo) {
      const existing = counts.get(user.id);
      if (existing) existing.count++;
      else counts.set(user.id, { user, count: 1 });
    }
  }

  const ranked = [...counts.values()]
    .filter((entry) => entry.count > 0)
    .sort((a, b) => b.count - a.count || a.user.name.localeCompare(b.user.name));

  const maxCount = ranked[0]?.count ?? 1;
  const totalCredits = ranked.reduce((sum, entry) => sum + entry.count, 0);

  return {
    entries: ranked.map((item, index) => ({
      user: item.user,
      rank: index + 1,
      count: item.count,
      sharePct: Math.round((item.count / totalCredits) * 100),
      barPct: Math.max(8, Math.round((item.count / maxCount) * 100)),
    })),
    uncreditedCount,
  };
}

// ---------- Grouping ----------

export type CompletedTaskGroup<T extends CompletedTaskLike> = {
  key: string;
  label: string;
  isToday: boolean;
  projectColor?: string;
  tasks: T[];
};

/** Groups completed tasks by Day (newest first), Project (count desc), or Assignee (count desc). */
export function groupCompletedTasks<T extends CompletedTaskLike>(
  tasks: readonly T[],
  groupBy: CompletedGroupBy,
  now = new Date(),
): CompletedTaskGroup<T>[] {
  const sorted = [...tasks].sort((a, b) => {
    const ta = a.completedAt ? new Date(a.completedAt).getTime() : 0;
    const tb = b.completedAt ? new Date(b.completedAt).getTime() : 0;
    return tb - ta || a.title.localeCompare(b.title);
  });

  if (groupBy === "project") {
    const map = new Map<string, CompletedTaskGroup<T>>();
    for (const task of sorted) {
      let group = map.get(task.projectId);
      if (!group) {
        group = {
          key: `project:${task.projectId}`,
          label: task.projectName,
          isToday: false,
          projectColor: task.projectColor,
          tasks: [],
        };
        map.set(task.projectId, group);
      }
      group.tasks.push(task);
    }
    return [...map.values()].sort(
      (a, b) => b.tasks.length - a.tasks.length || a.label.localeCompare(b.label),
    );
  }

  if (groupBy === "assignee") {
    const map = new Map<string, CompletedTaskGroup<T>>();
    for (const task of sorted) {
      const primary = task.creditedTo[0] ?? null;
      const key = primary ? `assignee:${primary.id}` : "assignee:unassigned";
      let group = map.get(key);
      if (!group) {
        group = {
          key,
          label: primary ? primary.name : "Unassigned",
          isToday: false,
          tasks: [],
        };
        map.set(key, group);
      }
      group.tasks.push(task);
    }
    return [...map.values()].sort((a, b) => {
      if (a.key === "assignee:unassigned") return 1;
      if (b.key === "assignee:unassigned") return -1;
      return b.tasks.length - a.tasks.length || a.label.localeCompare(b.label);
    });
  }

  // Default: Day (newest day first)
  const map = new Map<string, CompletedTaskGroup<T>>();
  for (const task of sorted) {
    const d = task.completedAt ? new Date(task.completedAt) : now;
    const dayKey = toLocalDateKey(d);
    let group = map.get(dayKey);
    if (!group) {
      const today = isToday(d) || dayKey === toLocalDateKey(now);
      const yesterday = isYesterday(d) || dayKey === toLocalDateKey(subDays(now, 1));
      const dateStr =
        d.getFullYear() === now.getFullYear()
          ? format(d, "EEE, MMM d")
          : format(d, "EEE, MMM d, yyyy");
      const label = today
        ? `Today · ${dateStr}`
        : yesterday
          ? `Yesterday · ${dateStr}`
          : dateStr;
      group = {
        key: `day:${dayKey}`,
        label,
        isToday: today,
        tasks: [],
      };
      map.set(dayKey, group);
    }
    group.tasks.push(task);
  }

  return [...map.values()];
}

// ---------- Subtasks ----------

export type CompletedRow<T extends CompletedTaskLike> = {
  task: T;
  /** 0, or how deep the row sits under parents shown in the same group. */
  depth: number;
  /** Subtasks nested under this row, at any depth. */
  nestedCount: number;
};

/**
 * The rows of one group, with subtasks right under their parent when it is in the same group.
 * A subtask whose parent isn't there (still open, finished in another period or group, or
 * filtered out) is a row of its own. Without `expanded`, everything is shown.
 */
export function nestCompletedRows<T extends CompletedTaskLike>(
  tasks: readonly T[],
  expanded?: ReadonlySet<string>,
): CompletedRow<T>[] {
  const here = new Set(tasks.map((t) => t.id));
  const childrenOf = new Map<string, T[]>();
  const roots: T[] = [];
  for (const task of tasks) {
    if (task.parentId === null || !here.has(task.parentId)) roots.push(task);
    else childrenOf.set(task.parentId, [...(childrenOf.get(task.parentId) ?? []), task]);
  }

  const rows: CompletedRow<T>[] = [];
  /** Adds the task's rows (unless a parent above is collapsed) and returns how many tasks they hold. */
  const visit = (task: T, depth: number, visible: boolean): number => {
    const row: CompletedRow<T> = { task, depth, nestedCount: 0 };
    if (visible) rows.push(row);
    const open = visible && (!expanded || expanded.has(task.id));
    for (const child of childrenOf.get(task.id) ?? []) row.nestedCount += visit(child, depth + 1, open);
    return row.nestedCount + 1;
  };
  for (const root of roots) visit(root, 0, true);
  return rows;
}

/** Local completion time label for a row, e.g. "10:14 AM". */
export function formatCompletedTime(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return format(d, "h:mm a");
}

/** Builds a clean Markdown summary suitable for standups and weekly check-ins; subtasks are indented. */
export function formatRecapMarkdown<T extends CompletedTaskLike>(opts: {
  spaceName: string;
  rangeLabel: string;
  groups: readonly CompletedTaskGroup<T>[];
  total: number;
}): string {
  const lines: string[] = [
    `## ${opts.spaceName} — Completed (${opts.rangeLabel})`,
    `${opts.total} task${opts.total === 1 ? "" : "s"} completed`,
    "",
  ];
  for (const group of opts.groups) {
    lines.push(`### ${group.label} (${group.tasks.length})`);
    for (const { task, depth } of nestCompletedRows(group.tasks)) {
      const people =
        task.creditedTo.length > 0 ? ` — ${task.creditedTo.map((u) => u.name).join(", ")}` : "";
      lines.push(`${"  ".repeat(depth)}- [x] ${task.title} (${task.projectName} / ${task.listName})${people}`);
    }
    lines.push("");
  }
  return lines.join("\n").trimEnd();
}
