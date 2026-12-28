"use client";

import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { usePathname, useRouter } from "next/navigation";
import { differenceInCalendarDays, startOfDay } from "date-fns";
import {
  IconCalendar,
  IconCheck,
  IconChevronDown,
  IconChevronLeft,
  IconChevronRight,
  IconCopy,
  IconFilter,
  IconUsers,
} from "@tabler/icons-react";
import { toast } from "sonner";
import { ProjectIcon } from "@/components/project-icon";
import { Avatar } from "@/components/tasks/avatar-stack";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useCompletedView, useReopenCompletedTask } from "@/hooks/use-completed";
import { useLocalStorage } from "@/hooks/use-local-storage";
import {
  buildDailyPace,
  buildLeaderboard,
  formatRecapMarkdown,
  groupCompletedTasks,
  nestCompletedRows,
  parseLocalDateKey,
  resolveCompletedRange,
  stepCompletedAnchor,
  toLocalDateKey,
  type CompletedGroupBy,
  type CompletedPeriod,
} from "@/lib/completed";
import { publishTaskOrder } from "@/lib/task-nav";
import { cn } from "@/lib/utils";
import type {
  CompletedTaskDTO,
  CompletedViewDTO,
  GetCompletedViewInput,
} from "@/server/services/completed";
import { CompletedSkeleton } from "./completed-skeleton";
import { CompletedTaskRow } from "./completed-task-row";
import { DailyPaceCard } from "./daily-pace-card";
import { LeaderboardCard } from "./leaderboard-card";

export type CompletedViewProps = {
  spaceId: string;
  spaceName: string;
};

const noopSubscribe = () => () => {};

const EMPTY: CompletedViewDTO = {
  tasks: [],
  paceSamples: [],
  previousSamples: [],
  projects: [],
  members: [],
  statusesByProject: {},
};

const PERIOD_OPTIONS: { id: CompletedPeriod; label: string }[] = [
  { id: "today", label: "Today" },
  { id: "week", label: "This week" },
  { id: "month", label: "This month" },
];

const GROUP_LABELS: Record<CompletedGroupBy, string> = {
  day: "Group: Day",
  project: "Group: Project",
  assignee: "Group: Assignee",
};

const toolbarButton =
  "inline-flex h-[30px] shrink-0 items-center gap-1.5 rounded-md border border-input bg-background px-2.5 text-[13px] font-medium text-foreground transition-colors hover:bg-sidebar-accent";

/**
 * Completed view (Weekly + Daily Pace & Leaderboard): review what the team or an individual
 * finished in any day, week, month or custom range. Matches SAVA TM's 880px centered list layout
 * and design tokens. Every range, day group and time here is in the browser's time zone, so nothing
 * but the skeleton renders until hydration (the server would use its own zone).
 */
export function CompletedView(props: CompletedViewProps) {
  const hydrated = useSyncExternalStore(noopSubscribe, () => true, () => false);
  return hydrated ? <CompletedScreen {...props} /> : <CompletedSkeleton />;
}

function CompletedScreen({ spaceId, spaceName }: CompletedViewProps) {
  const router = useRouter();
  const pathname = usePathname();

  const [period, setPeriod] = useState<CompletedPeriod>("week");
  const [anchor, setAnchor] = useState<Date>(() => new Date());
  // Set by Apply; the drafts are filled from the visible range each time the popover opens.
  const [customFrom, setCustomFrom] = useState<Date>(anchor);
  const [customTo, setCustomTo] = useState<Date>(anchor);
  const [customDraftFrom, setCustomDraftFrom] = useState("");
  const [customDraftTo, setCustomDraftTo] = useState("");
  const [customOpen, setCustomOpen] = useState(false);

  const [assigneeId, setAssigneeId] = useState<string | null>(null);
  const [projectId, setProjectId] = useState<string | null>(null);
  const [groupBy, setGroupBy] = useLocalStorage<CompletedGroupBy>(
    "sava.completed.groupBy",
    "day",
  );
  const [collapsedKeys, setCollapsedKeys] = useLocalStorage<string[]>(
    "sava.completed.collapsed",
    [],
  );
  // Parents whose subtasks are shown; collapsed is the default.
  const [expandedIds, setExpandedIds] = useLocalStorage<string[]>("sava.completed.expanded", []);
  const [copied, setCopied] = useState(false);

  const collapsed = useMemo(() => new Set(collapsedKeys), [collapsedKeys]);

  const resolved = useMemo(
    () =>
      resolveCompletedRange(period, anchor, {
        customFrom: period === "custom" ? customFrom : undefined,
        customTo: period === "custom" ? customTo : undefined,
      }),
    [period, anchor, customFrom, customTo],
  );

  const queryInput = useMemo<GetCompletedViewInput>(
    () => ({
      spaceId,
      from: resolved.from.toISOString(),
      to: resolved.to.toISOString(),
      prevFrom: resolved.prevFrom.toISOString(),
      prevTo: resolved.prevTo.toISOString(),
      paceFrom: resolved.paceFrom.toISOString(),
      paceTo: resolved.paceTo.toISOString(),
    }),
    [spaceId, resolved],
  );

  const query = useCompletedView(queryInput);
  const data = query.data ?? EMPTY;
  const reopen = useReopenCompletedTask(queryInput);

  // Tasks filtered by project (keeps all contributors visible in Leaderboard while filtering).
  const projectFilteredTasks = useMemo(
    () => (projectId ? data.tasks.filter((t) => t.projectId === projectId) : data.tasks),
    [data.tasks, projectId],
  );

  // Tasks filtered by both project and assignee (drives list, Daily Pace and summary count).
  const filteredTasks = useMemo(
    () =>
      assigneeId
        ? projectFilteredTasks.filter((t) => t.creditedTo.some((u) => u.id === assigneeId))
        : projectFilteredTasks,
    [projectFilteredTasks, assigneeId],
  );

  // Summary counts per project (respects the active assignee filter so chips stay accurate).
  const projectCounts = useMemo(() => {
    const byAssignee = assigneeId
      ? data.tasks.filter((t) => t.creditedTo.some((u) => u.id === assigneeId))
      : data.tasks;
    const map = new Map<string, number>();
    for (const t of byAssignee) map.set(t.projectId, (map.get(t.projectId) ?? 0) + 1);
    return data.projects
      .map((p) => ({ ...p, count: map.get(p.id) ?? 0 }))
      .filter((p) => p.count > 0 || p.id === projectId);
  }, [data.tasks, data.projects, assigneeId, projectId]);

  const filteredPaceSamples = useMemo(
    () =>
      data.paceSamples.filter((s) => {
        if (projectId && s.projectId !== projectId) return false;
        if (assigneeId && !s.creditedIds.includes(assigneeId)) return false;
        return true;
      }),
    [data.paceSamples, projectId, assigneeId],
  );

  const filteredPreviousTotal = useMemo(
    () =>
      data.previousSamples.filter((s) => {
        if (projectId && s.projectId !== projectId) return false;
        if (assigneeId && !s.creditedIds.includes(assigneeId)) return false;
        return true;
      }).length,
    [data.previousSamples, projectId, assigneeId],
  );

  const pace = useMemo(
    () =>
      buildDailyPace({
        periodTotal: filteredTasks.length,
        previousTotal: filteredPreviousTotal,
        comparisonLabel: resolved.comparisonLabel,
        paceFrom: resolved.paceFrom,
        paceTo: resolved.paceTo,
        samples: filteredPaceSamples,
        highlightDay: period === "today" ? anchor : new Date(),
      }),
    [filteredTasks.length, filteredPreviousTotal, resolved, filteredPaceSamples, period, anchor],
  );

  const leaderboard = useMemo(
    () => buildLeaderboard(projectFilteredTasks, data.members),
    [projectFilteredTasks, data.members],
  );

  const groups = useMemo(
    () => groupCompletedTasks(filteredTasks, groupBy),
    [filteredTasks, groupBy],
  );

  const rowsByGroup = useMemo(() => {
    const expanded = new Set(expandedIds);
    return new Map(groups.map((g) => [g.key, nestCompletedRows(g.tasks, expanded)]));
  }, [groups, expandedIds]);

  const toggleExpanded = useCallback(
    (taskId: string) =>
      setExpandedIds(
        expandedIds.includes(taskId) ? expandedIds.filter((id) => id !== taskId) : [...expandedIds, taskId],
      ),
    [expandedIds, setExpandedIds],
  );

  // Publish visible row order so ↑/↓ inside the task dialog steps through Completed rows.
  const rowOrder = useMemo(() => {
    const ids: string[] = [];
    for (const g of groups) {
      if (collapsed.has(g.key)) continue;
      for (const row of rowsByGroup.get(g.key) ?? []) ids.push(row.task.id);
    }
    return ids;
  }, [groups, rowsByGroup, collapsed]);

  useEffect(() => {
    publishTaskOrder(rowOrder);
  }, [rowOrder]);
  useEffect(() => () => publishTaskOrder([]), []);

  const openTask = useCallback(
    (taskId: string) => router.replace(`${pathname}?task=${taskId}`, { scroll: false }),
    [router, pathname],
  );

  const handleReopen = useCallback(
    (task: CompletedTaskDTO) => reopen.mutate({ taskId: task.id, title: task.title }),
    [reopen],
  );

  const toggleGroup = useCallback(
    (key: string) => {
      setCollapsedKeys(
        collapsedKeys.includes(key)
          ? collapsedKeys.filter((k) => k !== key)
          : [...collapsedKeys, key],
      );
    },
    [collapsedKeys, setCollapsedKeys],
  );

  function selectPeriod(next: CompletedPeriod) {
    setPeriod(next);
    if (next !== "custom") setAnchor(new Date());
  }

  function stepRange(direction: -1 | 1) {
    if (period === "custom") {
      const span = Math.max(
        1,
        differenceInCalendarDays(startOfDay(customTo), startOfDay(customFrom)) + 1,
      );
      const nextFrom = stepCompletedAnchor("custom", customFrom, direction, span);
      const nextTo = stepCompletedAnchor("custom", customTo, direction, span);
      setCustomFrom(nextFrom);
      setCustomTo(nextTo);
      setCustomDraftFrom(toLocalDateKey(nextFrom));
      setCustomDraftTo(toLocalDateKey(nextTo));
      return;
    }
    setAnchor((prev) => stepCompletedAnchor(period, prev, direction));
  }

  function applyCustomRange() {
    const start = parseLocalDateKey(customDraftFrom);
    const end = parseLocalDateKey(customDraftTo);
    if (!start || !end) {
      toast.error("Pick valid start and end dates.");
      return;
    }
    if (Math.abs(differenceInCalendarDays(end, start)) > 365) {
      toast.error("Custom range cannot exceed 366 days.");
      return;
    }
    setCustomFrom(start);
    setCustomTo(end);
    setPeriod("custom");
    setCustomOpen(false);
  }

  async function copyRecap() {
    try {
      const md = formatRecapMarkdown({
        spaceName,
        rangeLabel: resolved.rangeLabel,
        groups,
        total: filteredTasks.length,
      });
      await navigator.clipboard.writeText(md);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error("Couldn't copy the recap");
    }
  }

  const selectedMember = assigneeId
    ? data.members.find((m) => m.id === assigneeId) ?? null
    : null;
  const selectedProject = projectId
    ? data.projects.find((p) => p.id === projectId) ?? null
    : null;

  if (query.isPending) return <CompletedSkeleton />;

  return (
    <div>
      {/* Full-width header band matching SAVA TM ListView / MyTasks */}
      <header className="w-full border-b border-border bg-sidebar/50 pb-4">
        <div className="mx-auto w-full max-w-[928px] px-4 pt-5 md:px-6">
          {/* Breadcrumb + Copy recap */}
          <div className="flex h-5 items-center gap-1.5 text-[13px]">
            <span className="truncate text-muted-foreground">{spaceName}</span>
            <span className="text-xs text-muted-foreground">/</span>
            <span className="font-medium text-foreground/80">Activity &amp; Recap</span>
            <span className="grow" />
            <button
              type="button"
              onClick={() => void copyRecap()}
              className="inline-flex h-[30px] items-center gap-1.5 rounded-md px-2.5 text-[13px] font-medium text-foreground/80 transition-colors hover:bg-sidebar-accent hover:text-foreground"
            >
              {copied ? (
                <>
                  <IconCheck className="size-3.5 text-done" stroke={2.2} aria-hidden />
                  Copied
                </>
              ) : (
                <>
                  <IconCopy className="size-3.5 text-muted-foreground" stroke={1.8} aria-hidden />
                  Copy recap
                </>
              )}
            </button>
          </div>

          {/* Page title + segmented period switcher */}
          <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
            <h1 className="text-[28px] font-semibold leading-[34px] tracking-[-0.02em] text-foreground">
              Completed
            </h1>

            <div
              role="tablist"
              aria-label="Time period"
              className="inline-flex h-8 items-center gap-0.5 rounded-md bg-pill p-0.5"
            >
              {PERIOD_OPTIONS.map((opt) => {
                const active = period === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => selectPeriod(opt.id)}
                    className={cn(
                      "inline-flex h-7 items-center justify-center rounded-[5px] px-2.5 text-[13px] font-medium transition-colors",
                      active
                        ? "bg-background text-foreground shadow-xs"
                        : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {opt.label}
                  </button>
                );
              })}

              <Popover
                open={customOpen}
                onOpenChange={(open) => {
                  setCustomOpen(open);
                  if (open) {
                    setCustomDraftFrom(toLocalDateKey(resolved.from));
                    setCustomDraftTo(toLocalDateKey(resolved.to));
                  }
                }}
              >
                <PopoverTrigger
                  render={
                    <button
                      type="button"
                      role="tab"
                      aria-selected={period === "custom"}
                      className={cn(
                        "inline-flex h-7 items-center justify-center rounded-[5px] px-2.5 text-[13px] font-medium transition-colors",
                        period === "custom"
                          ? "bg-background text-foreground shadow-xs"
                          : "text-muted-foreground hover:text-foreground",
                      )}
                    />
                  }
                >
                  Custom
                </PopoverTrigger>
                <PopoverContent align="end" className="w-[264px] p-3">
                  <div className="space-y-3">
                    <p className="text-xs font-semibold text-foreground">Custom date range</p>
                    <div className="space-y-2">
                      <label className="flex flex-col gap-1 text-xs text-muted-foreground">
                        From
                        <input
                          type="date"
                          value={customDraftFrom}
                          onChange={(e) => setCustomDraftFrom(e.target.value)}
                          className="h-8 rounded-md border border-input bg-background px-2 text-sm text-foreground outline-none focus-visible:border-ring"
                        />
                      </label>
                      <label className="flex flex-col gap-1 text-xs text-muted-foreground">
                        To
                        <input
                          type="date"
                          value={customDraftTo}
                          onChange={(e) => setCustomDraftTo(e.target.value)}
                          className="h-8 rounded-md border border-input bg-background px-2 text-sm text-foreground outline-none focus-visible:border-ring"
                        />
                      </label>
                    </div>
                    <div className="flex justify-end gap-1.5">
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => setCustomOpen(false)}
                      >
                        Cancel
                      </Button>
                      <Button type="button" size="sm" onClick={applyCustomRange}>
                        Apply
                      </Button>
                    </div>
                  </div>
                </PopoverContent>
              </Popover>
            </div>
          </div>

          {/* Date stepper + right-aligned filters */}
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <div className="inline-flex h-[30px] items-center overflow-hidden rounded-md border border-input bg-background">
              <button
                type="button"
                aria-label="Previous period"
                onClick={() => stepRange(-1)}
                className="flex size-7 items-center justify-center text-muted-foreground hover:bg-sidebar-accent hover:text-foreground"
              >
                <IconChevronLeft className="size-3.5" stroke={2} aria-hidden />
              </button>
              <span className="flex h-full items-center border-x border-divider px-2.5 text-[13px] font-medium text-foreground tabular-nums">
                {resolved.rangeLabel}
              </span>
              <button
                type="button"
                aria-label="Next period"
                disabled={!resolved.canStepForward}
                onClick={() => stepRange(1)}
                className="flex size-7 items-center justify-center text-muted-foreground hover:bg-sidebar-accent hover:text-foreground disabled:pointer-events-none disabled:opacity-35"
              >
                <IconChevronRight className="size-3.5" stroke={2} aria-hidden />
              </button>
            </div>

            {resolved.canStepForward && period !== "custom" && (
              <button
                type="button"
                onClick={() => setAnchor(new Date())}
                className="h-[30px] rounded-md px-2 text-xs font-medium text-primary hover:bg-selected"
              >
                Current
              </button>
            )}

            <span className="grow" />

            {/* Assignee filter */}
            <DropdownMenu>
              <DropdownMenuTrigger
                render={
                  <button
                    type="button"
                    className={cn(
                      toolbarButton,
                      selectedMember &&
                        "border-transparent bg-selected text-selected-foreground hover:bg-selected",
                    )}
                  />
                }
              >
                <IconUsers className="size-3.5 shrink-0 opacity-75" stroke={1.8} aria-hidden />
                <span className="max-w-[120px] truncate">
                  {selectedMember ? selectedMember.name : "Everyone"}
                </span>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="min-w-48">
                <DropdownMenuGroup>
                  <DropdownMenuLabel>Member</DropdownMenuLabel>
                  <DropdownMenuItem onClick={() => setAssigneeId(null)}>
                    <span className="grow">Everyone</span>
                    {assigneeId === null && <IconCheck className="size-4" aria-hidden />}
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  {data.members.map((member) => (
                    <DropdownMenuItem
                      key={member.id}
                      onClick={() => setAssigneeId(member.id)}
                    >
                      <Avatar user={member} className="size-5 text-[9px]" />
                      <span className="grow truncate">{member.name}</span>
                      {assigneeId === member.id && <IconCheck className="size-4" aria-hidden />}
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuGroup>
              </DropdownMenuContent>
            </DropdownMenu>

            {/* Project filter */}
            <DropdownMenu>
              <DropdownMenuTrigger
                render={
                  <button
                    type="button"
                    className={cn(
                      toolbarButton,
                      selectedProject &&
                        "border-transparent bg-selected text-selected-foreground hover:bg-selected",
                    )}
                  />
                }
              >
                <IconFilter className="size-3.5 shrink-0 opacity-75" stroke={1.8} aria-hidden />
                <span className="max-w-[130px] truncate">
                  {selectedProject ? selectedProject.name : "All projects"}
                </span>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="min-w-48">
                <DropdownMenuGroup>
                  <DropdownMenuLabel>Project</DropdownMenuLabel>
                  <DropdownMenuItem onClick={() => setProjectId(null)}>
                    <span className="grow">All projects</span>
                    {projectId === null && <IconCheck className="size-4" aria-hidden />}
                  </DropdownMenuItem>
                  {data.projects.length > 0 && <DropdownMenuSeparator />}
                  {data.projects.map((project) => (
                    <DropdownMenuItem
                      key={project.id}
                      onClick={() => setProjectId(project.id)}
                    >
                      <ProjectIcon icon={project.icon} color={project.color} className="size-3.5" />
                      <span className="grow truncate">{project.name}</span>
                      {projectId === project.id && <IconCheck className="size-4" aria-hidden />}
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuGroup>
              </DropdownMenuContent>
            </DropdownMenu>

            {/* Group by menu */}
            <DropdownMenu>
              <DropdownMenuTrigger
                render={<button type="button" className={toolbarButton} />}
              >
                <IconCalendar className="size-3.5 shrink-0 opacity-75" stroke={1.8} aria-hidden />
                <span>{GROUP_LABELS[groupBy]}</span>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="min-w-40">
                <DropdownMenuGroup>
                  <DropdownMenuLabel>Group by</DropdownMenuLabel>
                  {(["day", "project", "assignee"] as const).map((mode) => (
                    <DropdownMenuItem key={mode} onClick={() => setGroupBy(mode)}>
                      <span className="grow capitalize">{mode}</span>
                      {groupBy === mode && <IconCheck className="size-4" aria-hidden />}
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuGroup>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>

          {/* Summary chip strip */}
          <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-border pt-3">
            <span className="inline-flex h-[26px] items-center gap-1.5 rounded-md bg-done/15 px-2.5 text-xs font-semibold text-done">
              <span>Completed</span>
              <span className="tabular-nums">{filteredTasks.length}</span>
            </span>

            {projectCounts.map((proj) => {
              const active = projectId === proj.id;
              return (
                <button
                  key={proj.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setProjectId(active ? null : proj.id)}
                  className={cn(
                    "inline-flex h-[26px] items-center gap-1.5 rounded-md border px-2.5 text-xs transition-colors",
                    active
                      ? "border-transparent bg-selected text-selected-foreground"
                      : "border-border bg-background text-foreground/80 hover:bg-sidebar-accent",
                  )}
                >
                  <span
                    className="size-[7px] shrink-0 rounded-[2px]"
                    style={{ backgroundColor: proj.color }}
                  />
                  <span>{proj.name}</span>
                  <span className="font-semibold text-foreground tabular-nums">{proj.count}</span>
                </button>
              );
            })}

            {/* Only while another period loads, not on every background refetch. */}
            {query.isPlaceholderData && (
              <span className="ml-auto text-xs text-muted-foreground">Updating…</span>
            )}
          </div>
        </div>
      </header>

      {/* Centered content column */}
      <div className="mx-auto w-full max-w-[928px] px-4 pb-24 pt-5 md:px-6">
        {!query.data ? (
          <div className="mt-10 text-center">
            <p className="text-sm font-medium text-foreground">Couldn&apos;t load completed tasks.</p>
            <div className="mt-4 flex justify-center">
              <Button type="button" variant="outline" size="sm" onClick={() => void query.refetch()}>
                Try again
              </Button>
            </div>
          </div>
        ) : (
          <>
            {/* Daily Pace + Team Leaderboard grid */}
            <div className="grid grid-cols-1 gap-4 md:grid-cols-[1.28fr_1fr]">
              <DailyPaceCard
                total={filteredTasks.length}
                pace={pace}
                totalLabel={period === "today" ? resolved.periodLabel : "done"}
            caption={
              period !== "today"
                ? undefined
                : resolved.canStepForward
                  ? `7 days to ${resolved.periodLabel}`
                  : "Last 7 days"
            }
              />
              <LeaderboardCard
                leaderboard={leaderboard}
                periodLabel={resolved.periodLabel}
                memberCount={data.members.length}
                selectedAssigneeId={assigneeId}
                onSelectAssignee={setAssigneeId}
              />
            </div>

            {/* Completed task groups */}
            {groups.length === 0 ? (
              <div className="mt-10 text-center">
                <p className="text-sm font-medium text-foreground">
                  No completed tasks in this period.
                </p>
                <p className="mt-1 text-[13px] text-muted-foreground">
                  {assigneeId || projectId
                    ? "Try clearing the active member or project filter, or choose an earlier period."
                    : "Tasks marked Done in any project show up here."}
                </p>
                {(assigneeId || projectId) && (
                  <div className="mt-4 flex justify-center">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        setAssigneeId(null);
                        setProjectId(null);
                      }}
                    >
                      Clear filters
                    </Button>
                  </div>
                )}
              </div>
            ) : (
              <div className="mt-6 flex flex-col gap-5">
                {groups.map((group, index) => {
                  const isOpen = !collapsed.has(group.key);
                  const showColumns = index === 0;
                  const subtasks = group.tasks.filter((t) => t.parentId !== null).length;

                  return (
                    <section key={group.key}>
                      <button
                        type="button"
                        aria-expanded={isOpen}
                        onClick={() => toggleGroup(group.key)}
                        className="flex h-8 w-full items-center border-b border-border"
                      >
                        <span className="flex w-5 shrink-0 justify-center text-muted-foreground">
                          {isOpen ? (
                            <IconChevronDown className="size-3" strokeWidth={3} aria-hidden />
                          ) : (
                            <IconChevronRight className="size-3" strokeWidth={3} aria-hidden />
                          )}
                        </span>
                        <span
                          className={cn(
                            "flex h-6 shrink-0 items-center gap-1.5 rounded-md pl-2 pr-2.5",
                            group.isToday ? "bg-done text-white" : "bg-pill text-foreground/80",
                          )}
                        >
                          {group.projectColor && (
                            <span
                              className="size-2 shrink-0 rounded-[2px]"
                              style={{ backgroundColor: group.projectColor }}
                            />
                          )}
                          <span className="text-xs font-semibold uppercase tracking-[0.04em]">
                            {group.label}
                          </span>
                        </span>
                        <span className="ml-2 text-[13px] text-muted-foreground tabular-nums">
                          {group.tasks.length}
                          {subtasks > 0 && ` · incl. ${subtasks} subtask${subtasks === 1 ? "" : "s"}`}
                        </span>
                        {showColumns && (
                          <>
                            <span className="grow" />
                            <span className="hidden w-[196px] shrink-0 text-left text-xs text-muted-foreground md:inline">
                              Project / List
                            </span>
                            <span className="hidden w-[72px] shrink-0 text-left text-xs text-muted-foreground md:inline">
                              Assignee
                            </span>
                            <span className="hidden w-[84px] shrink-0 text-right text-xs text-muted-foreground md:inline">
                              Completed
                            </span>
                          </>
                        )}
                      </button>

                      {isOpen && (
                        <div>
                          {(rowsByGroup.get(group.key) ?? []).map(({ task, depth, nestedCount }) => (
                            <CompletedTaskRow
                              key={task.id}
                              task={task}
                              statuses={data.statusesByProject[task.projectId] ?? [task.status]}
                              reopening={reopen.isPending && reopen.variables?.taskId === task.id}
                              depth={depth}
                              nestedCount={nestedCount}
                              expanded={expandedIds.includes(task.id)}
                              onToggleExpanded={toggleExpanded}
                              onOpenTask={openTask}
                              onReopen={handleReopen}
                            />
                          ))}
                        </div>
                      )}
                    </section>
                  );
                })}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
