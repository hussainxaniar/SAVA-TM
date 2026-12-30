"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  IconCheck,
  IconChevronDown,
  IconChevronRight,
  IconCircleCheck,
  IconSearch,
  IconStack2,
  IconX,
} from "@tabler/icons-react";
import { ListIcon } from "@/components/list-icon";
import { ProjectIcon } from "@/components/project-icon";
import { AvatarStack } from "@/components/tasks/avatar-stack";
import { PriorityFlag } from "@/components/tasks/priority-flag";
import { StatusControl, StatusGlyph, SubtaskGlyph } from "@/components/tasks/status-icon";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { useLocalStorage } from "@/hooks/use-local-storage";
import { useProjectSearch, useProjectSearchStatus } from "@/hooks/use-search";
import { formatDue } from "@/lib/list-view";
import {
  groupProjectSearchTasks,
  MAX_SEARCH_QUERY_LEN,
  PROJECT_SEARCH_EVENT,
  type ProjectSearchRequest,
  type SearchGroupBy,
} from "@/lib/search";
import { publishTaskOrder } from "@/lib/task-nav";
import { cn } from "@/lib/utils";
import type { ProjectSearchHeaderDTO } from "@/server/services/search";
import type { TaskRowDTO } from "@/server/services/types";
import { HighlightedTitle } from "./highlighted-title";

export type ProjectSearchViewProps = {
  spaceId: string;
  header: ProjectSearchHeaderDTO;
  initialQuery: string;
  initialListId: string | null;
  initialIncludeCompleted: boolean;
};

const GROUP_LABELS: Record<SearchGroupBy, string> = {
  status: "Group: Status",
  list: "Group: List",
  none: "Group: None",
};

const DUE_CLASS = {
  overdue: "text-overdue font-medium",
  today: "text-success font-medium",
  default: "text-muted-foreground",
} as const;

const toolbarButton =
  "inline-flex h-[30px] shrink-0 items-center gap-1.5 rounded-md border border-input bg-background px-2.5 text-[13px] font-medium text-foreground transition-colors hover:bg-sidebar-accent";

/**
 * Dedicated Project Search View (Approved Option B Refined):
 * - Always sorted by relevance (no Sort button).
 * - Two header toolbar controls: "Show completed (N)" and "Group: Status" (Status / List / None).
 * - Inline search input debounced by 200 ms via shared `useDebouncedValue`, paired with a pinned
 *   "List" label and horizontally scrollable list filter chips.
 * - List column shows only the list icon + name (no redundant project name).
 */
export function ProjectSearchView({
  spaceId,
  header,
  initialQuery,
  initialListId,
  initialIncludeCompleted,
}: ProjectSearchViewProps) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const [query, setQuery] = useState(initialQuery);
  const [listId, setListId] = useState<string | null>(initialListId);
  const [includeCompleted, setIncludeCompleted] = useState(initialIncludeCompleted);
  const [groupBy, setGroupBy] = useLocalStorage<SearchGroupBy>(
    "sava.projectSearch.groupBy",
    "status",
  );
  const [collapsedKeys, setCollapsedKeys] = useLocalStorage<string[]>(
    `sava.projectSearch.collapsed.${header.id}`,
    [],
  );

  const inputRef = useRef<HTMLInputElement>(null);
  const debouncedQuery = useDebouncedValue(query, 200);
  const effectiveQuery = query.trim() === "" ? "" : debouncedQuery.trim();

  // A search started from the ⌘K window while this page is open.
  useEffect(() => {
    function onRequest(e: Event) {
      const { detail } = e as CustomEvent<ProjectSearchRequest>;
      setQuery(detail.query);
      setListId(null);
      setIncludeCompleted(detail.includeCompleted);
    }
    window.addEventListener(PROJECT_SEARCH_EVENT, onRequest);
    return () => window.removeEventListener(PROJECT_SEARCH_EVENT, onRequest);
  }, []);

  // Keep URL search params in sync with the debounced search state while preserving `?task=`.
  useEffect(() => {
    const next = new URLSearchParams();
    if (effectiveQuery) next.set("q", effectiveQuery);
    if (listId) next.set("list", listId);
    if (includeCompleted) next.set("completed", "1");
    const openTaskId = searchParams.get("task");
    if (openTaskId) next.set("task", openTaskId);

    const nextStr = next.toString();
    const curStr = searchParams.toString();
    if (nextStr !== curStr) {
      router.replace(`${pathname}${nextStr ? `?${nextStr}` : ""}`, { scroll: false });
    }
  }, [effectiveQuery, listId, includeCompleted, pathname, router, searchParams]);

  // Auto-focus when arriving with an empty query.
  useEffect(() => {
    if (!initialQuery) inputRef.current?.focus();
  }, [initialQuery]);

  const queryInput = useMemo(
    () => ({
      projectId: header.id,
      query: effectiveQuery,
      listId,
      includeCompleted,
    }),
    [header.id, effectiveQuery, listId, includeCompleted],
  );

  const search = useProjectSearch(queryInput);
  const statusMutation = useProjectSearchStatus(queryInput);
  const data = effectiveQuery ? search.data : undefined;

  const listsWithCounts = useMemo(() => {
    const counts = new Map((data?.lists ?? []).map((l) => [l.id, l.matchCount]));
    return header.lists.map((l) => ({
      ...l,
      matchCount: data ? (counts.get(l.id) ?? 0) : null,
    }));
  }, [header.lists, data]);

  const totalAcrossLists = useMemo(
    () => (data ? data.lists.reduce((sum, l) => sum + l.matchCount, 0) : null),
    [data],
  );

  const groups = useMemo(
    () =>
      data
        ? groupProjectSearchTasks(data.tasks, data.statuses, header.lists, groupBy)
        : [],
    [data, header.lists, groupBy],
  );

  const collapsed = useMemo(() => new Set(collapsedKeys), [collapsedKeys]);

  // Publish visible row order so ↑/↓ inside TaskDialog steps through search hits.
  const rowOrder = useMemo(() => {
    const ids: string[] = [];
    for (const g of groups) {
      if (collapsed.has(g.key)) continue;
      for (const t of g.tasks) ids.push(t.id);
    }
    return ids;
  }, [groups, collapsed]);

  useEffect(() => {
    publishTaskOrder(rowOrder);
  }, [rowOrder]);
  useEffect(() => () => publishTaskOrder([]), []);

  const openTask = useCallback(
    (taskId: string) => {
      const next = new URLSearchParams(searchParams.toString());
      next.set("task", taskId);
      router.replace(`${pathname}?${next.toString()}`, { scroll: false });
    },
    [pathname, router, searchParams],
  );

  const onSetStatus = useCallback(
    (task: TaskRowDTO, statusId: string, completeSubtasks?: boolean) => {
      const to = (data?.statuses ?? header.statuses).find((s) => s.id === statusId);
      if (!to) return;
      statusMutation.mutate({
        taskId: task.id,
        title: task.title,
        from: task.status,
        to,
        completeSubtasks,
      });
    },
    [data?.statuses, header.statuses, statusMutation],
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

  const showListColumn = groupBy !== "list" && listId === null;
  const visibleCount = data ? data.totalMatches : 0;
  const shownCount = data ? data.tasks.length : 0;
  const completedCount = data?.totalCompletedMatches ?? 0;
  const statuses = data?.statuses ?? header.statuses;

  return (
    <div>
      {/* Header band matching SAVA TM list/completed views */}
      <header className="w-full border-b border-border bg-sidebar/50 pb-3.5">
        <div className="mx-auto w-full max-w-[928px] px-4 pt-5 md:px-6">
          {/* Breadcrumb */}
          <div className="flex h-5 items-center gap-1.5 text-[13px]">
            <ProjectIcon icon={header.icon} color={header.color} className="size-3.5" />
            <Link
              href={`/s/${spaceId}/p/${header.id}`}
              className="truncate text-muted-foreground hover:text-foreground"
            >
              {header.name}
            </Link>
            <span className="text-xs text-muted-foreground">/</span>
            <span className="font-medium text-foreground/80">Search</span>
          </div>

          {/* Title + 2 toolbar controls (Show completed, Group) */}
          <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-baseline gap-2.5">
              <h1 className="text-[28px] font-semibold leading-[34px] tracking-[-0.02em] text-foreground">
                {header.name}
              </h1>
              <span className="text-[13px] text-muted-foreground tabular-nums">
                {effectiveQuery
                  ? data
                    ? `${visibleCount} ${includeCompleted ? "" : "open "}match${visibleCount === 1 ? "" : "es"} for “${effectiveQuery}”`
                    : `Searching for “${effectiveQuery}”…`
                  : `Search across ${header.lists.length} list${header.lists.length === 1 ? "" : "s"}`}
              </span>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                aria-pressed={includeCompleted}
                onClick={() => setIncludeCompleted((v) => !v)}
                className={cn(
                  toolbarButton,
                  includeCompleted &&
                    "border-transparent bg-selected text-selected-foreground hover:bg-selected",
                )}
              >
                {includeCompleted ? (
                  <IconCheck className="size-3.5 shrink-0" stroke={2.2} aria-hidden />
                ) : (
                  <IconCircleCheck
                    className="size-3.5 shrink-0 opacity-75"
                    stroke={1.8}
                    aria-hidden
                  />
                )}
                <span>
                  Show completed
                  {completedCount > 0 ? ` (${completedCount})` : ""}
                </span>
              </button>

              <DropdownMenu>
                <DropdownMenuTrigger
                  render={<button type="button" className={toolbarButton} />}
                >
                  <IconStack2 className="size-3.5 shrink-0 opacity-75" stroke={1.8} aria-hidden />
                  <span>{GROUP_LABELS[groupBy]}</span>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="min-w-40">
                  <DropdownMenuGroup>
                    <DropdownMenuLabel>Group by</DropdownMenuLabel>
                    {(
                      [
                        { id: "status", label: "Status" },
                        { id: "list", label: "List" },
                        { id: "none", label: "None" },
                      ] as const
                    ).map((opt) => (
                      <DropdownMenuItem key={opt.id} onClick={() => setGroupBy(opt.id)}>
                        <span className="grow">{opt.label}</span>
                        {groupBy === opt.id && <IconCheck className="size-4" aria-hidden />}
                      </DropdownMenuItem>
                    ))}
                  </DropdownMenuGroup>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          </div>

          {/* Inline search input + pinned "List" label + horizontally scrollable list chips */}
          <div className="mt-3 flex flex-col gap-2.5 border-t border-border pt-3 md:flex-row md:items-center">
            <div
              className={cn(
                "flex h-8 w-full shrink-0 items-center gap-2 rounded-md border bg-background px-2.5 transition-colors md:w-[300px]",
                query.trim()
                  ? "border-primary ring-2 ring-selected"
                  : "border-input focus-within:border-primary focus-within:ring-2 focus-within:ring-selected",
              )}
            >
              <IconSearch
                className={cn(
                  "size-3.5 shrink-0",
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
                onChange={(e) => setQuery(e.target.value)}
                placeholder={`Search in ${header.name}…`}
                aria-label={`Search tasks in ${header.name}`}
                className="min-w-0 flex-1 bg-transparent text-[13px] text-foreground outline-none placeholder:text-muted-foreground"
              />
              {effectiveQuery && data && (
                <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                  {visibleCount}
                </span>
              )}
              {query.length > 0 && (
                <button
                  type="button"
                  aria-label="Clear search"
                  onClick={() => {
                    setQuery("");
                    inputRef.current?.focus();
                  }}
                  className="flex size-[18px] shrink-0 items-center justify-center rounded-full bg-pill text-muted-foreground hover:text-foreground"
                >
                  <IconX className="size-2.5" stroke={2.4} aria-hidden />
                </button>
              )}
            </div>

            <div className="flex min-w-0 flex-1 items-center">
              <span className="mr-2.5 inline-flex h-5 shrink-0 items-center border-r border-border pr-2.5 text-xs font-semibold text-muted-foreground">
                List
              </span>
              <div className="relative flex min-w-0 flex-1 items-center overflow-hidden">
                <div className="flex items-center gap-1.5 overflow-x-auto pr-8 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                  <button
                    type="button"
                    aria-pressed={listId === null}
                    onClick={() => setListId(null)}
                    className={cn(
                      "inline-flex h-7 shrink-0 items-center gap-1.5 rounded-md border px-2.5 text-xs font-medium whitespace-nowrap transition-colors",
                      listId === null
                        ? "border-primary bg-selected font-semibold text-selected-foreground"
                        : "border-input bg-background text-body hover:bg-sidebar-accent",
                    )}
                  >
                    <span>All lists</span>
                    {totalAcrossLists !== null && (
                      <span
                        className={cn(
                          "text-[11px] tabular-nums",
                          listId === null ? "text-selected-foreground/85" : "text-muted-foreground",
                        )}
                      >
                        {totalAcrossLists}
                      </span>
                    )}
                  </button>

                  {listsWithCounts.map((list) => {
                    const active = listId === list.id;
                    return (
                      <button
                        key={list.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setListId(active ? null : list.id)}
                        className={cn(
                          "inline-flex h-7 shrink-0 items-center gap-1.5 rounded-md border px-2.5 text-xs font-medium whitespace-nowrap transition-colors",
                          active
                            ? "border-primary bg-selected font-semibold text-selected-foreground"
                            : "border-input bg-background text-body hover:bg-sidebar-accent",
                        )}
                      >
                        <span>{list.name}</span>
                        {list.matchCount !== null && (
                          <span
                            className={cn(
                              "text-[11px] tabular-nums",
                              active ? "text-selected-foreground/85" : "text-muted-foreground",
                            )}
                          >
                            {list.matchCount}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
                <div
                  aria-hidden
                  className="pointer-events-none absolute inset-y-0 right-0 w-8 bg-gradient-to-l from-sidebar/80 to-transparent"
                />
              </div>
            </div>
          </div>
        </div>
      </header>

      {/* Main results column */}
      <div className="mx-auto w-full max-w-[928px] px-4 pb-24 pt-5 md:px-6">
        {!effectiveQuery ? (
          <div className="mt-10 text-center">
            <p className="text-sm font-medium text-foreground">
              Type a word to search titles in {header.name}
            </p>
            <p className="mt-1 text-[13px] text-muted-foreground">
              Results are ranked by relevance and grouped by status by default.
            </p>
          </div>
        ) : search.isPending && !data ? (
          <div className="space-y-5">
            {[0, 1].map((g) => (
              <section key={g}>
                <div className="flex h-8 items-center gap-2 border-b border-border">
                  <div className="h-5 w-24 animate-pulse rounded-md bg-muted" />
                  <div className="h-3 w-4 animate-pulse rounded bg-muted" />
                </div>
                {[0, 1, 2].map((r) => (
                  <div key={r} className="flex h-9 items-center gap-3 border-b border-divider">
                    <div className="size-4 shrink-0 animate-pulse rounded-full bg-muted" />
                    <div
                      className={cn(
                        "h-3.5 animate-pulse rounded bg-muted",
                        r === 0 ? "w-1/2" : "w-1/3",
                      )}
                    />
                    <span className="grow" />
                    <div className="hidden h-3 w-24 animate-pulse rounded bg-muted md:block" />
                    <div className="size-5 animate-pulse rounded-full bg-muted" />
                  </div>
                ))}
              </section>
            ))}
          </div>
        ) : search.isError ? (
          <div className="mt-10 text-center">
            <p className="text-sm font-medium text-foreground">Couldn&apos;t load search results.</p>
            <button
              type="button"
              onClick={() => void search.refetch()}
              className="mt-3 inline-flex h-8 items-center rounded-md border border-input bg-background px-3 text-xs font-medium text-foreground hover:bg-sidebar-accent"
            >
              Try again
            </button>
          </div>
        ) : groups.length === 0 ? (
          <div className="mt-10 text-center">
            <p className="text-sm font-medium text-foreground">
              No {includeCompleted ? "" : "open "}tasks match &ldquo;{effectiveQuery}&rdquo;
            </p>
            <p className="mt-1 text-[13px] text-muted-foreground">
              {listId
                ? "Try switching back to All lists or broadening your search."
                : "Try a different keyword or include completed tasks."}
            </p>
            <div className="mt-4 flex flex-wrap justify-center gap-2">
              {!includeCompleted && completedCount > 0 && (
                <button
                  type="button"
                  onClick={() => setIncludeCompleted(true)}
                  className={toolbarButton}
                >
                  <IconCircleCheck className="size-3.5 text-done" aria-hidden />
                  Show completed ({completedCount})
                </button>
              )}
              {listId !== null && (
                <button type="button" onClick={() => setListId(null)} className={toolbarButton}>
                  Show all lists
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-5">
            {visibleCount > shownCount && (
              <p role="status" className="rounded-md bg-pill px-3 py-2 text-[13px] text-foreground">
                Showing the {shownCount} most relevant of {visibleCount} matches. Add another word
                or pick a list to narrow them down.
              </p>
            )}
            {groups.map((group, groupIndex) => {
              const isOpen = !collapsed.has(group.key);
              const showColumns = groupIndex === 0;
              const isDoneGroup = group.status?.category === "DONE";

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

                    {group.kind === "status" && group.status ? (
                      <span
                        className={cn(
                          "flex h-6 shrink-0 items-center gap-1.5 rounded-md pl-2 pr-2.5",
                          isDoneGroup ? "bg-done text-white" : "bg-pill text-foreground/80",
                        )}
                      >
                        <StatusGlyph status={group.status} statuses={statuses} size={13} pill />
                        <span className="text-xs font-semibold uppercase tracking-[0.04em]">
                          {group.label}
                        </span>
                      </span>
                    ) : group.kind === "list" ? (
                      <span className="flex h-6 shrink-0 items-center gap-1.5 rounded-md bg-pill px-2.5 text-xs font-semibold text-foreground/80">
                        <ListIcon icon={group.listIcon ?? null} className="size-3.5 text-muted-foreground" />
                        <span>{group.label}</span>
                      </span>
                    ) : (
                      <span className="text-xs font-semibold text-foreground/80">
                        {group.label}
                      </span>
                    )}

                    <span className="ml-2 text-[13px] text-muted-foreground tabular-nums">
                      {group.tasks.length}
                    </span>

                    {showColumns && (
                      <>
                        <span className="grow" />
                        {showListColumn && (
                          <span className="hidden w-[168px] shrink-0 pr-3 text-left text-xs text-muted-foreground md:inline">
                            List
                          </span>
                        )}
                        <span className="hidden w-[72px] shrink-0 text-left text-xs text-muted-foreground md:inline">
                          Assignee
                        </span>
                        <span className="hidden w-24 shrink-0 text-left text-xs text-muted-foreground md:inline">
                          Due
                        </span>
                        <span className="hidden w-8 shrink-0 text-center text-xs text-muted-foreground md:inline">
                          Pri
                        </span>
                      </>
                    )}
                  </button>

                  {isOpen && (
                    <div>
                      {group.tasks.map((task) => {
                        const done = task.completedAt !== null;
                        const due = task.dueDate
                          ? formatDue(task.dueDate, task.dueHasTime, { completed: done })
                          : null;

                        return (
                          <div
                            key={task.id}
                            role="button"
                            tabIndex={0}
                            data-row-id={task.id}
                            onClick={() => openTask(task.id)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter" || e.key === " ") {
                                e.preventDefault();
                                openTask(task.id);
                              }
                            }}
                            className="group/row flex min-h-9 cursor-pointer items-start border-b border-divider py-2.5 hover:bg-sidebar md:h-9 md:items-center md:py-0 md:hover:-mx-2 md:hover:rounded-md md:hover:px-2"
                          >
                            {/* Indent aligned with StatusGroup chevron */}
                            <div className="hidden w-5 shrink-0 md:block" />

                            {/* Interactive status control */}
                            <span
                              className="mr-2.5 mt-0.5 flex size-[18px] shrink-0 items-center justify-center md:mt-0"
                              onClick={(e) => e.stopPropagation()}
                              onPointerDown={(e) => e.stopPropagation()}
                              onKeyDown={(e) => e.stopPropagation()}
                            >
                              <StatusControl
                                task={task}
                                statuses={statuses}
                                size={16}
                                onSetStatus={onSetStatus}
                              />
                            </span>

                            {/* Title + subtask count + mobile meta */}
                            <div className="flex min-w-0 flex-1 flex-col gap-1 pr-3 md:flex-row md:items-center md:gap-2">
                              <HighlightedTitle
                                title={task.title}
                                query={effectiveQuery}
                                className={cn(
                                  "truncate text-sm leading-[18px]",
                                  done
                                    ? "text-muted-foreground line-through"
                                    : "text-foreground",
                                )}
                              />

                              {task.subtaskCount > 0 && (
                                <span className="hidden shrink-0 items-center gap-1 text-xs text-muted-foreground tabular-nums md:inline-flex">
                                  <SubtaskGlyph size={12} />
                                  <span>
                                    {task.subtaskCount - task.openSubtaskCount}/{task.subtaskCount}
                                  </span>
                                </span>
                              )}

                              {/* Mobile meta line: list name only + due */}
                              <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground md:hidden">
                                {showListColumn && task.listName && (
                                  <span className="inline-flex items-center gap-1">
                                    <ListIcon
                                      icon={task.listIcon}
                                      className="size-3.5 shrink-0 text-muted-foreground"
                                    />
                                    <span className="truncate">{task.listName}</span>
                                  </span>
                                )}
                                {due && <span className={DUE_CLASS[due.tone]}>{due.label}</span>}
                                {task.priority < 4 && (
                                  <PriorityFlag priority={task.priority} size={13} />
                                )}
                              </div>
                            </div>

                            {/* Desktop List-only lane (no redundant project name) */}
                            {showListColumn && (
                              <div className="hidden w-[168px] shrink-0 items-center gap-1.5 overflow-hidden pr-3 text-xs text-body md:flex">
                                <ListIcon
                                  icon={task.listIcon}
                                  className="size-3.5 shrink-0 text-muted-foreground"
                                />
                                <span className="truncate">{task.listName}</span>
                              </div>
                            )}

                            {/* Assignee */}
                            <div className="flex shrink-0 items-center pt-0.5 md:w-[72px] md:pt-0">
                              <AvatarStack users={task.assignees} />
                            </div>

                            {/* Due */}
                            <div
                              className={cn(
                                "hidden w-24 shrink-0 truncate text-[13px] tabular-nums md:block",
                                due ? DUE_CLASS[due.tone] : "text-muted-foreground",
                              )}
                            >
                              {due ? due.label : "—"}
                            </div>

                            {/* Priority */}
                            <div className="hidden w-8 shrink-0 items-center justify-center md:flex">
                              {task.priority < 4 ? (
                                <PriorityFlag priority={task.priority} size={14} />
                              ) : null}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </section>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
