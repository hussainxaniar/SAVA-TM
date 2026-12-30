"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { LIVE_REFETCH_MS } from "@/lib/live-refetch";
import { searchProjectTasksAction, searchSpaceTasksAction } from "@/server/actions/search";
import { setCompletedAction, updateTaskAction } from "@/server/actions/tasks";
import type {
  ProjectSearchResultDTO,
  SearchProjectTasksInput,
  SearchSpaceTasksInput,
} from "@/server/services/search";
import type { StatusDTO } from "@/server/services/types";
import { unwrap } from "./use-list-view";

/*
 * TanStack Query hooks for global ⌘K search and the dedicated project search page.
 * Queries only fire when the debounced query is non-empty (`enabled`).
 */

export const globalSearchKey = (input: SearchSpaceTasksInput) =>
  [
    "search",
    "space",
    input.spaceId,
    input.query.trim().toLowerCase(),
    input.projectId ?? "",
    input.includeCompleted ? "all" : "open",
    input.perProjectLimit ?? 10,
  ] as const;

export const projectSearchKey = (input: SearchProjectTasksInput) =>
  [
    "search",
    "project",
    input.projectId,
    input.query.trim().toLowerCase(),
    input.listId ?? "",
    input.includeCompleted ? "all" : "open",
  ] as const;

export function useGlobalSearch(input: SearchSpaceTasksInput, enabled: boolean) {
  const hasQuery = input.query.trim().length > 0;
  return useQuery({
    queryKey: globalSearchKey(input),
    queryFn: async () => unwrap(await searchSpaceTasksAction(input)),
    enabled: enabled && hasQuery,
    placeholderData: keepPreviousData,
    staleTime: 10_000,
  });
}

export function useProjectSearch(input: SearchProjectTasksInput) {
  const hasQuery = input.query.trim().length > 0;
  return useQuery({
    queryKey: projectSearchKey(input),
    queryFn: async () => unwrap(await searchProjectTasksAction(input)),
    enabled: hasQuery,
    placeholderData: keepPreviousData,
    refetchInterval: hasQuery ? LIVE_REFETCH_MS : false,
    refetchOnMount: "always",
  });
}

/**
 * Optimistic status change right inside the Project Search view (mirrors My Tasks):
 * updates the row's status immediately and invalidates search + list + completed caches.
 */
export function useProjectSearchStatus(queryInput: SearchProjectTasksInput) {
  const qc = useQueryClient();
  const key = projectSearchKey(queryInput);

  return useMutation({
    mutationFn: async (v: {
      taskId: string;
      title: string;
      from: StatusDTO;
      to: StatusDTO;
      completeSubtasks?: boolean;
    }) => {
      if (v.to.category === "DONE" && v.completeSubtasks) {
        await unwrap(
          await setCompletedAction({
            taskId: v.taskId,
            completed: true,
            includeSubtasks: true,
          }),
        );
      }
      return unwrap(
        await updateTaskAction({
          taskId: v.taskId,
          statusId: v.to.id,
        }),
      );
    },
    onMutate: async (v) => {
      await qc.cancelQueries({ queryKey: key });
      const prev = qc.getQueryData<ProjectSearchResultDTO>(key);
      if (prev) {
        const nowDone = v.to.category === "DONE";
        const wasDone = v.from.category === "DONE";
        const nextTasks = prev.tasks
          .map((t) =>
            t.id === v.taskId
              ? {
                  ...t,
                  status: v.to,
                  completedAt: nowDone ? (t.completedAt ?? new Date().toISOString()) : null,
                }
              : t,
          )
          .filter((t) => prev.includeCompleted || t.completedAt === null);

        const openDelta = nowDone && !wasDone ? -1 : !nowDone && wasDone ? 1 : 0;
        qc.setQueryData<ProjectSearchResultDTO>(key, {
          ...prev,
          tasks: nextTasks,
          totalMatches: prev.totalMatches - (prev.tasks.length - nextTasks.length),
          totalOpenMatches: Math.max(0, prev.totalOpenMatches + openDelta),
          totalCompletedMatches: Math.max(0, prev.totalCompletedMatches - openDelta),
        });
      }
      return { prev };
    },
    onError: (error, _v, context) => {
      if (context?.prev) qc.setQueryData(key, context.prev);
      toast.error(error instanceof Error ? error.message : "Something went wrong. Try again.");
    },
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: ["search"] });
      void qc.invalidateQueries({ queryKey: ["tasks"] });
      void qc.invalidateQueries({ queryKey: ["my-tasks"] });
      void qc.invalidateQueries({ queryKey: ["completed"] });
      void qc.invalidateQueries({ queryKey: ["task"] });
    },
  });
}
