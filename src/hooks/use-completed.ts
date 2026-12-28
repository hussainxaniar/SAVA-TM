"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { LIVE_REFETCH_MS } from "@/lib/live-refetch";
import { getCompletedViewAction } from "@/server/actions/completed";
import { setCompletedAction, undoReopenAction } from "@/server/actions/tasks";
import type { CompletedViewDTO, GetCompletedViewInput } from "@/server/services/completed";
import { unwrap } from "./use-list-view";

/*
 * TanStack Query hooks for the Completed view: fetches live completed tasks for the active
 * period (refetched every 15 s like other live views) and supports optimistic Reopen with
 * a 10-second Undo toast.
 */

export const completedKey = (input: GetCompletedViewInput) =>
  [
    "completed",
    input.spaceId,
    input.from,
    input.to,
    input.paceFrom ?? "",
    input.paceTo ?? "",
  ] as const;

export function useCompletedView(input: GetCompletedViewInput) {
  return useQuery({
    queryKey: completedKey(input),
    queryFn: async () => unwrap(await getCompletedViewAction(input)),
    placeholderData: keepPreviousData,
    refetchInterval: LIVE_REFETCH_MS,
    refetchOnMount: "always", // tasks completed elsewhere show as soon as the page opens
  });
}

/**
 * Reopens a completed task back into its project's first To do status. Removes the row
 * optimistically from the active Completed query and shows a 10-second Undo toast.
 */
export function useReopenCompletedTask(queryInput: GetCompletedViewInput) {
  const qc = useQueryClient();
  const key = completedKey(queryInput);

  return useMutation({
    mutationFn: async (v: { taskId: string; title: string }) =>
      unwrap(await setCompletedAction({ taskId: v.taskId, completed: false })),
    onMutate: async (v) => {
      await qc.cancelQueries({ queryKey: key });
      const prev = qc.getQueryData<CompletedViewDTO>(key);
      if (prev) {
        const removed = prev.tasks.find((t) => t.id === v.taskId);
        qc.setQueryData<CompletedViewDTO>(key, {
          ...prev,
          tasks: prev.tasks.filter((t) => t.id !== v.taskId),
          paceSamples: removed?.completedAt
            ? removeOneSample(prev.paceSamples, removed.completedAt, removed.projectId)
            : prev.paceSamples,
        });
      }
      return { prev };
    },
    onError: (error, _v, context) => {
      if (context?.prev) qc.setQueryData(key, context.prev);
      toast.error(error instanceof Error ? error.message : "Something went wrong. Try again.");
    },
    onSuccess: (_r, v) => {
      toast(`Reopened "${v.title}"`, {
        duration: 10_000,
        action: {
          label: "Undo",
          onClick: async () => {
            const res = await undoReopenAction({ taskId: v.taskId });
            if (!res.ok) toast.error(res.error.message);
            void qc.invalidateQueries({ queryKey: ["completed"] });
            void qc.invalidateQueries({ queryKey: ["tasks"] });
            void qc.invalidateQueries({ queryKey: ["my-tasks"] });
            void qc.invalidateQueries({ queryKey: ["task"] });
          },
        },
      });
    },
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: ["completed"] });
      void qc.invalidateQueries({ queryKey: ["tasks"] });
      void qc.invalidateQueries({ queryKey: ["my-tasks"] });
      void qc.invalidateQueries({ queryKey: ["task"] });
    },
  });
}

function removeOneSample<T extends { completedAt: string; projectId: string }>(
  samples: readonly T[],
  completedAt: string,
  projectId: string,
): T[] {
  let dropped = false;
  return samples.filter((s) => {
    if (!dropped && s.completedAt === completedAt && s.projectId === projectId) {
      dropped = true;
      return false;
    }
    return true;
  });
}
