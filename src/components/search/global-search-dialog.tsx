"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  IconArrowRight,
  IconCheck,
  IconCircleCheck,
  IconSearch,
  IconX,
} from "@tabler/icons-react";
import { AvatarStack } from "@/components/tasks/avatar-stack";
import { PriorityFlag } from "@/components/tasks/priority-flag";
import { StatusGlyph, SubtaskGlyph } from "@/components/tasks/status-icon";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { useGlobalSearch } from "@/hooks/use-search";
import { formatDue } from "@/lib/list-view";
import {
  DEFAULT_PER_PROJECT_LIMIT,
  GLOBAL_SEARCH_EVENT,
  MAX_SEARCH_QUERY_LEN,
  projectSearchHref,
  requestProjectSearch,
} from "@/lib/search";
import { cn } from "@/lib/utils";
import type { SearchTaskDTO } from "@/server/services/search";
import type { SidebarDTO } from "@/server/services/types";
import { HighlightedTitle } from "./highlighted-title";

export type GlobalSearchDialogProps = {
  spaceId: string;
  projects: SidebarDTO["projects"];
};

type NavItem =
  | { kind: "task"; key: string; task: SearchTaskDTO }
  | {
      kind: "show-all";
      key: string;
      projectId: string;
      projectName: string;
      projectColor: string;
      totalCount: number;
      shownCount: number;
    };

const DUE_CLASS = {
  overdue: "text-overdue font-medium",
  today: "text-success font-medium",
  default: "text-muted-foreground",
} as const;

/**
 * Global ⌘K Task Search Modal (Approved Draft 2):
 * - Opened from the sidebar trigger, `⌘K`/`Ctrl+K`, or `/`.
 * - Debounces typing by 200 ms via the shared `useDebouncedValue` hook.
 * - Excludes completed tasks by default (opt-in "Show completed" toggle pinned on the right).
 * - Pinned "Project" label on the left; only the project filter chips scroll horizontally.
 * - Vertically scrollable results body, capped at 10 results per project with a "Show all" row
 *   that redirects into `/s/[spaceId]/p/[projectId]/search?q=...`.
 */
export function GlobalSearchDialog({ spaceId, projects }: GlobalSearchDialogProps) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [projectId, setProjectId] = useState<string | null>(null);
  const [includeCompleted, setIncludeCompleted] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);

  const inputRef = useRef<HTMLInputElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const debouncedQuery = useDebouncedValue(query, 200);
  // Clearing the field clears results immediately without waiting for the debounce timer.
  const effectiveQuery = query.trim() === "" ? "" : debouncedQuery.trim();

  const searchInput = useMemo(
    () => ({
      spaceId,
      query: effectiveQuery,
      projectId,
      includeCompleted,
      perProjectLimit: DEFAULT_PER_PROJECT_LIMIT,
    }),
    [spaceId, effectiveQuery, projectId, includeCompleted],
  );

  const search = useGlobalSearch(searchInput, open);
  const data = effectiveQuery ? search.data : undefined;
  const isWaitingDebounce = query.trim() !== "" && query.trim() !== effectiveQuery;
  // Skeleton only when there is nothing to show yet; otherwise the previous results stay put.
  const isBusy = !data && (isWaitingDebounce || (effectiveQuery !== "" && search.isFetching));

  // Open on sidebar trigger, ⌘K / Ctrl+K, or / (dispatched as GLOBAL_SEARCH_EVENT).
  useEffect(() => {
    function onOpen() {
      setOpen(true);
      setActiveIndex(0);
    }
    window.addEventListener(GLOBAL_SEARCH_EVENT, onOpen);
    return () => window.removeEventListener(GLOBAL_SEARCH_EVENT, onOpen);
  }, []);

  // Re-focus input whenever the modal opens.
  useEffect(() => {
    if (!open) return;
    const id = window.requestAnimationFrame(() => inputRef.current?.focus());
    return () => window.cancelAnimationFrame(id);
  }, [open]);

  const handleOpenChange = useCallback((next: boolean) => {
    setOpen(next);
    if (!next) {
      setQuery("");
      setProjectId(null);
      setIncludeCompleted(false);
      setActiveIndex(0);
    }
  }, []);

  // Flat list of keyboard-selectable items (every task row + every "Show all" row).
  const navItems = useMemo<NavItem[]>(() => {
    if (!data) return [];
    const items: NavItem[] = [];
    for (const group of data.groups) {
      for (const task of group.tasks) {
        items.push({ kind: "task", key: `task:${task.id}`, task });
      }
      if (group.hasMore) {
        items.push({
          kind: "show-all",
          key: `more:${group.project.id}`,
          projectId: group.project.id,
          projectName: group.project.name,
          projectColor: group.project.color,
          totalCount: group.totalCount,
          shownCount: group.tasks.length,
        });
      }
    }
    return items;
  }, [data]);

  const clampedIndex =
    navItems.length === 0 ? -1 : Math.min(Math.max(0, activeIndex), navItems.length - 1);

  const openTask = useCallback(
    (taskId: string) => {
      const params = new URLSearchParams(searchParams.toString());
      params.set("task", taskId);
      setOpen(false);
      router.push(`${pathname}?${params.toString()}`, { scroll: false });
    },
    [pathname, router, searchParams],
  );

  const openProjectSearch = useCallback(
    (targetProjectId: string) => {
      const nextQuery = query.trim();
      setOpen(false);
      if (pathname === `/s/${spaceId}/p/${targetProjectId}/search`) {
        requestProjectSearch({ query: nextQuery, includeCompleted });
        return;
      }
      router.push(
        projectSearchHref(spaceId, targetProjectId, nextQuery, { includeCompleted }),
      );
    },
    [spaceId, pathname, query, includeCompleted, router],
  );

  const activateItem = useCallback(
    (item: NavItem) => {
      if (item.kind === "task") openTask(item.task.id);
      else openProjectSearch(item.projectId);
    },
    [openTask, openProjectSearch],
  );

  const projectChips = useMemo(() => {
    const countMap = new Map((data?.projects ?? []).map((p) => [p.id, p.matchCount]));
    return projects.map((p) => ({
      id: p.id,
      name: p.name,
      color: p.color,
      count: data ? (countMap.get(p.id) ?? 0) : null,
    }));
  }, [projects, data]);

  // Cycle project scope with Tab (All projects → Project 1 → Project 2 → … → All projects).
  const cycleProject = useCallback(
    (direction: 1 | -1) => {
      const ids: (string | null)[] = [null, ...projectChips.map((p) => p.id)];
      const cur = ids.indexOf(projectId);
      const next = ids[(cur + direction + ids.length) % ids.length];
      setProjectId(next);
      setActiveIndex(0);
    },
    [projectChips, projectId],
  );

  const scrollItemIntoView = useCallback((index: number) => {
    const item = navItems[index];
    if (!item || !bodyRef.current) return;
    const el = bodyRef.current.querySelector<HTMLElement>(
      `[data-search-key="${CSS.escape(item.key)}"]`,
    );
    el?.scrollIntoView({ block: "nearest" });
  }, [navItems]);

  function onInputKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (navItems.length === 0) return;
      const next = (clampedIndex + 1) % navItems.length;
      setActiveIndex(next);
      scrollItemIntoView(next);
      return;
    }
    if (e.key === "ArrowUp") {
      e.preventDefault();
      if (navItems.length === 0) return;
      const next = (clampedIndex - 1 + navItems.length) % navItems.length;
      setActiveIndex(next);
      scrollItemIntoView(next);
      return;
    }
    if (e.key === "Enter" && clampedIndex >= 0 && navItems[clampedIndex]) {
      e.preventDefault();
      activateItem(navItems[clampedIndex]);
      return;
    }
    if (e.key === "Tab") {
      e.preventDefault();
      cycleProject(e.shiftKey ? -1 : 1);
    }
  }

  const matchedProjectCount = data
    ? data.projects.filter((p) => p.matchCount > 0).length
    : 0;
  const visibleTotal = data
    ? projectId
      ? (data.projects.find((p) => p.id === projectId)?.matchCount ?? 0)
      : data.totalMatches
    : 0;

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent
        showCloseButton={false}
        // minmax(0,1fr): without it the chip row widens the grid past a phone-sized dialog.
        className="top-[8%] translate-y-0 grid-cols-[minmax(0,1fr)] gap-0 overflow-hidden p-0 sm:max-w-[760px]"
      >
        <DialogTitle className="sr-only">Search tasks</DialogTitle>

        {/* Top search input row */}
        <div className="flex h-12 shrink-0 items-center gap-2.5 border-b border-border bg-background px-4">
          <IconSearch
            className={cn(
              "size-4 shrink-0 transition-colors",
              query.trim() ? "text-primary" : "text-muted-foreground",
            )}
            stroke={2}
            aria-hidden
          />
          <input
            ref={inputRef}
            type="text"
            value={query}
            maxLength={MAX_SEARCH_QUERY_LEN}
            onChange={(e) => {
              setQuery(e.target.value);
              setActiveIndex(0);
            }}
            onKeyDown={onInputKeyDown}
            placeholder="Search tasks by title…"
            aria-label="Search tasks by title"
            className="min-w-0 flex-1 bg-transparent text-sm text-foreground outline-none placeholder:text-muted-foreground"
          />
          {effectiveQuery && data && (
            <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
              {visibleTotal} match{visibleTotal === 1 ? "" : "es"}
            </span>
          )}
          {query.length > 0 && (
            <button
              type="button"
              aria-label="Clear search"
              onClick={() => {
                setQuery("");
                setActiveIndex(0);
                inputRef.current?.focus();
              }}
              className="flex size-5 shrink-0 items-center justify-center rounded-full bg-pill text-muted-foreground hover:text-foreground"
            >
              <IconX className="size-3" stroke={2.4} aria-hidden />
            </button>
          )}
        </div>

        {/* Project filter row: pinned "Project" label + horizontally scrollable chips + pinned Show completed */}
        <div className="flex h-[46px] shrink-0 items-center border-b border-border bg-sidebar pl-4">
          <span className="mr-2.5 flex h-[22px] shrink-0 items-center border-r border-border pr-3 text-xs font-semibold text-muted-foreground">
            Project
          </span>

          <div className="relative flex min-w-0 flex-1 items-center overflow-hidden">
            <div className="flex items-center gap-1.5 overflow-x-auto py-1.5 pr-8 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              <button
                type="button"
                aria-pressed={projectId === null}
                onClick={() => {
                  setProjectId(null);
                  setActiveIndex(0);
                }}
                className={cn(
                  "inline-flex h-7 shrink-0 items-center gap-1.5 rounded-md border px-2.5 text-xs font-medium whitespace-nowrap transition-colors",
                  projectId === null
                    ? "border-primary bg-selected font-semibold text-selected-foreground"
                    : "border-input bg-background text-body hover:bg-sidebar-accent",
                )}
              >
                <span>All projects</span>
                {data && (
                  <span
                    className={cn(
                      "text-[11px] tabular-nums",
                      projectId === null ? "text-selected-foreground/85" : "text-muted-foreground",
                    )}
                  >
                    {data.totalMatches}
                  </span>
                )}
              </button>

              {projectChips.map((proj) => {
                const active = projectId === proj.id;
                return (
                  <button
                    key={proj.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => {
                      setProjectId(active ? null : proj.id);
                      setActiveIndex(0);
                    }}
                    className={cn(
                      "inline-flex h-7 shrink-0 items-center gap-1.5 rounded-md border px-2.5 text-xs font-medium whitespace-nowrap transition-colors",
                      active
                        ? "border-primary bg-selected font-semibold text-selected-foreground"
                        : "border-input bg-background text-body hover:bg-sidebar-accent",
                    )}
                  >
                    <span
                      className="size-[7px] shrink-0 rounded-[2px]"
                      style={{ backgroundColor: proj.color }}
                    />
                    <span>{proj.name}</span>
                    {proj.count !== null && (
                      <span
                        className={cn(
                          "text-[11px] tabular-nums",
                          active ? "text-selected-foreground/85" : "text-muted-foreground",
                        )}
                      >
                        {proj.count}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
            <div
              aria-hidden
              className="pointer-events-none absolute inset-y-0 right-0 w-8 bg-gradient-to-l from-sidebar to-transparent"
            />
          </div>

          <div className="ml-1 flex h-6 shrink-0 items-center border-l border-border pl-2.5 pr-3">
            <button
              type="button"
              aria-pressed={includeCompleted}
              onClick={() => {
                setIncludeCompleted((v) => !v);
                setActiveIndex(0);
              }}
              className={cn(
                "inline-flex h-[26px] items-center gap-1 rounded-md border px-2 text-[11px] font-medium whitespace-nowrap transition-colors",
                includeCompleted
                  ? "border-primary bg-selected text-selected-foreground"
                  : "border-input bg-background text-muted-foreground hover:bg-sidebar-accent hover:text-foreground",
              )}
            >
              {includeCompleted ? (
                <IconCheck className="size-3" stroke={2.4} aria-hidden />
              ) : (
                <IconCircleCheck className="size-3" stroke={2} aria-hidden />
              )}
              <span>Show completed</span>
              {!includeCompleted && data && data.totalCompletedMatches > 0 && (
                <span className="tabular-nums">({data.totalCompletedMatches})</span>
              )}
            </button>
          </div>
        </div>

        {/* Scrollable results body */}
        <div
          ref={bodyRef}
          className="max-h-[min(520px,58dvh)] min-h-[220px] overflow-y-auto overscroll-contain px-4 py-3"
        >
          {effectiveQuery === "" && !isWaitingDebounce ? (
            <div className="flex flex-col items-center justify-center py-12 text-center">
              <p className="text-sm font-medium text-foreground">Search task titles</p>
              <p className="mt-1 text-xs text-muted-foreground">
                Type a word or phrase to match open tasks across your projects.
              </p>
              {projects.length > 0 && (
                <div className="mt-4 flex flex-wrap justify-center gap-1.5">
                  {projects.slice(0, 6).map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => openProjectSearch(p.id)}
                      className="inline-flex h-7 items-center gap-1.5 rounded-md border border-border bg-sidebar px-2.5 text-xs text-body hover:bg-sidebar-accent hover:text-foreground"
                    >
                      <span
                        className="size-[7px] shrink-0 rounded-[2px]"
                        style={{ backgroundColor: p.color }}
                      />
                      <span>{p.name}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          ) : isBusy ? (
            <div className="space-y-2 py-2">
              <div className="h-5 w-32 animate-pulse rounded bg-muted" />
              {[0, 1, 2, 3].map((i) => (
                <div key={i} className="flex h-9 items-center gap-3 border-b border-divider">
                  <div className="size-4 shrink-0 animate-pulse rounded-full bg-muted" />
                  <div
                    className={cn(
                      "h-3.5 animate-pulse rounded bg-muted",
                      i % 2 === 0 ? "w-1/2" : "w-2/5",
                    )}
                  />
                  <span className="grow" />
                  <div className="hidden h-3 w-24 animate-pulse rounded bg-muted sm:block" />
                </div>
              ))}
            </div>
          ) : search.isError ? (
            <div className="py-12 text-center">
              <p className="text-sm font-medium text-foreground">Couldn&apos;t load search results.</p>
              <button
                type="button"
                onClick={() => void search.refetch()}
                className="mt-3 inline-flex h-8 items-center rounded-md border border-input bg-background px-3 text-xs font-medium text-foreground hover:bg-sidebar-accent"
              >
                Try again
              </button>
            </div>
          ) : !data || data.groups.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-12 text-center">
              <p className="text-sm font-medium text-foreground">
                No {includeCompleted ? "" : "open "}tasks match &ldquo;{effectiveQuery}&rdquo;
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                Try a shorter word or check another project.
              </p>
              <div className="mt-4 flex flex-wrap justify-center gap-2">
                {!includeCompleted && data && data.totalCompletedMatches > 0 && (
                  <button
                    type="button"
                    onClick={() => setIncludeCompleted(true)}
                    className="inline-flex h-8 items-center gap-1.5 rounded-md border border-input bg-background px-3 text-xs font-medium text-foreground hover:bg-sidebar-accent"
                  >
                    <IconCircleCheck className="size-3.5 text-done" aria-hidden />
                    Show {data.totalCompletedMatches} completed match
                    {data.totalCompletedMatches === 1 ? "" : "es"}
                  </button>
                )}
                {projectId !== null && data && data.totalMatches > 0 && (
                  <button
                    type="button"
                    onClick={() => setProjectId(null)}
                    className="inline-flex h-8 items-center rounded-md border border-input bg-background px-3 text-xs font-medium text-foreground hover:bg-sidebar-accent"
                  >
                    Search all projects ({data.totalMatches})
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div className="flex flex-col gap-3.5">
              {data.groups.map((group, groupIndex) => {
                const statuses = data.statusesByProject[group.project.id] ?? [];
                const showColumns = groupIndex === 0;
                const moreKey = `more:${group.project.id}`;
                const moreNavIdx = navItems.findIndex((item) => item.key === moreKey);

                return (
                  <section key={group.project.id} className="flex flex-col">
                    {/* Project group header */}
                    <div className="flex h-[30px] items-center gap-2 border-b border-border px-1">
                      <span
                        className="size-2 shrink-0 rounded-[2px]"
                        style={{ backgroundColor: group.project.color }}
                      />
                      <span className="text-[13px] font-semibold text-foreground">
                        {group.project.name}
                      </span>
                      <span className="text-xs text-muted-foreground tabular-nums">
                        {group.hasMore
                          ? `showing ${group.tasks.length} of ${group.totalCount}`
                          : `${group.totalCount} match${group.totalCount === 1 ? "" : "es"}`}
                      </span>
                      {showColumns && (
                        <>
                          <span className="grow" />
                          <span className="hidden w-[160px] shrink-0 pr-3 text-left text-[11px] font-medium text-muted-foreground sm:inline">
                            List
                          </span>
                          <span className="hidden w-[60px] shrink-0 text-left text-[11px] font-medium text-muted-foreground md:inline">
                            Assignee
                          </span>
                          <span className="hidden w-[72px] shrink-0 text-left text-[11px] font-medium text-muted-foreground sm:inline">
                            Due
                          </span>
                          <span className="hidden w-6 shrink-0 text-center text-[11px] font-medium text-muted-foreground sm:inline">
                            P
                          </span>
                        </>
                      )}
                    </div>

                    {/* Matching task rows (max 10 per project) */}
                    {group.tasks.map((task) => {
                      const rowKey = `task:${task.id}`;
                      const idx = navItems.findIndex((item) => item.key === rowKey);
                      const selected = idx === clampedIndex;
                      const done = task.completedAt !== null;
                      const due = task.dueDate
                        ? formatDue(task.dueDate, task.dueHasTime, { completed: done })
                        : null;

                      return (
                        <button
                          key={task.id}
                          type="button"
                          data-search-key={rowKey}
                          onMouseEnter={() => {
                            if (idx !== -1) setActiveIndex(idx);
                          }}
                          onClick={() => openTask(task.id)}
                          className={cn(
                            "flex min-h-9 w-full items-center gap-2 border-b border-divider px-1.5 py-1.5 text-left transition-colors sm:h-9 sm:py-0",
                            selected
                              ? "rounded-md border-b-transparent bg-selected"
                              : "hover:rounded-md hover:bg-sidebar",
                          )}
                        >
                          <StatusGlyph
                            status={task.status}
                            statuses={statuses.length > 0 ? statuses : [task.status]}
                            size={15}
                          />
                          <div className="flex min-w-0 flex-1 flex-col gap-0.5 sm:flex-row sm:items-center sm:gap-2">
                            <HighlightedTitle
                              title={task.title}
                              query={effectiveQuery}
                              selected={selected}
                              className={cn(
                                "truncate text-sm leading-[18px]",
                                done
                                  ? "text-muted-foreground line-through"
                                  : "text-foreground",
                              )}
                            />
                            {task.subtaskCount > 0 && (
                              <span className="hidden shrink-0 items-center gap-1 rounded-[4px] bg-pill px-1.5 py-0.5 text-[11px] text-muted-foreground tabular-nums sm:inline-flex">
                                <SubtaskGlyph size={11} />
                                {task.subtaskCount}
                              </span>
                            )}
                            <span className="truncate text-xs text-muted-foreground sm:hidden">
                              {task.projectName} / {task.listName}
                            </span>
                          </div>

                          <div className="hidden w-[160px] shrink-0 items-center gap-1.5 overflow-hidden pr-3 text-xs text-muted-foreground sm:flex">
                            <span
                              className="size-[7px] shrink-0 rounded-[2px]"
                              style={{ backgroundColor: task.projectColor }}
                            />
                            <span className="shrink-0 font-medium text-body">
                              {task.projectName}
                            </span>
                            {task.listName && (
                              <>
                                <span className="opacity-60">/</span>
                                <span className="truncate">{task.listName}</span>
                              </>
                            )}
                          </div>

                          <div className="hidden w-[60px] shrink-0 items-center md:flex">
                            <AvatarStack users={task.assignees} />
                          </div>

                          <span
                            className={cn(
                              "hidden w-[72px] shrink-0 truncate text-xs tabular-nums sm:inline",
                              due ? DUE_CLASS[due.tone] : "text-muted-foreground",
                            )}
                          >
                            {due ? due.label : "—"}
                          </span>

                          <div className="hidden w-6 shrink-0 items-center justify-center sm:flex">
                            {task.priority < 4 ? (
                              <PriorityFlag priority={task.priority} size={13} />
                            ) : (
                              <span className="size-3" />
                            )}
                          </div>
                        </button>
                      );
                    })}

                    {/* Per-project "Show all" redirect row when > 10 matches */}
                    {group.hasMore && (
                      <button
                        type="button"
                        data-search-key={moreKey}
                        onMouseEnter={() => {
                          if (moreNavIdx !== -1) setActiveIndex(moreNavIdx);
                        }}
                        onClick={() => openProjectSearch(group.project.id)}
                        className={cn(
                          "mt-0.5 flex h-[34px] w-full items-center gap-2 rounded-md px-2 text-left text-xs font-medium transition-colors",
                          moreNavIdx === clampedIndex
                            ? "bg-selected text-selected-foreground"
                            : "text-primary hover:bg-selected hover:text-selected-foreground",
                        )}
                      >
                        <span
                          className="size-[7px] shrink-0 rounded-[2px]"
                          style={{ backgroundColor: group.project.color }}
                        />
                        <span className="min-w-0 flex-1 truncate">
                          Show all {group.totalCount} results in {group.project.name}
                        </span>
                        <span className="shrink-0 text-[11px] opacity-80 tabular-nums">
                          +{group.totalCount - group.tasks.length} more
                        </span>
                        <IconArrowRight className="size-3.5 shrink-0" stroke={2} aria-hidden />
                      </button>
                    )}
                  </section>
                );
              })}
            </div>
          )}
        </div>

        {/* Clean footer with keyboard legend + live result summary */}
        <div className="flex h-10 shrink-0 items-center justify-between border-t border-border bg-sidebar px-4 text-xs text-muted-foreground">
          <div className="hidden items-center gap-3 sm:flex">
            <span className="inline-flex items-center gap-1">
              <kbd className="rounded-[4px] border border-input bg-background px-1 font-mono text-[11px] text-body">
                ↑↓
              </kbd>
              Navigate
            </span>
            <span className="inline-flex items-center gap-1">
              <kbd className="rounded-[4px] border border-input bg-background px-1 font-mono text-[11px] text-body">
                ↵
              </kbd>
              Open
            </span>
            <span className="inline-flex items-center gap-1">
              <kbd className="rounded-[4px] border border-input bg-background px-1 font-mono text-[11px] text-body">
                Tab
              </kbd>
              Next project
            </span>
            <span className="inline-flex items-center gap-1">
              <kbd className="rounded-[4px] border border-input bg-background px-1 font-mono text-[11px] text-body">
                Esc
              </kbd>
              Close
            </span>
          </div>
          <span className="ml-auto tabular-nums">
            {effectiveQuery && data
              ? projectId
                ? `${visibleTotal} ${includeCompleted ? "" : "open "}result${visibleTotal === 1 ? "" : "s"} in ${
                    projectChips.find((p) => p.id === projectId)?.name ?? "project"
                  }`
                : `${data.totalMatches} ${includeCompleted ? "" : "open "}result${data.totalMatches === 1 ? "" : "s"} across ${matchedProjectCount} project${matchedProjectCount === 1 ? "" : "s"}`
              : "Search by task title"}
          </span>
        </div>
      </DialogContent>
    </Dialog>
  );
}
