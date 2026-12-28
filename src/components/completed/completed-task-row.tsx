"use client";

import { memo } from "react";
import { IconArrowBackUp, IconChevronDown, IconChevronRight } from "@tabler/icons-react";
import { AvatarStack } from "@/components/tasks/avatar-stack";
import { StatusGlyph, SubtaskGlyph } from "@/components/tasks/status-icon";
import { formatCompletedTime } from "@/lib/completed";
import { cn } from "@/lib/utils";
import type { CompletedTaskDTO } from "@/server/services/completed";
import type { StatusDTO } from "@/server/services/types";

export type CompletedTaskRowProps = {
  task: CompletedTaskDTO;
  statuses: readonly StatusDTO[];
  reopening?: boolean;
  /** Levels under a parent shown above it (nestCompletedRows). */
  depth?: number;
  /** Subtasks nested under this row; 0 = no arrow. */
  nestedCount?: number;
  expanded?: boolean;
  onToggleExpanded: (taskId: string) => void;
  onOpenTask: (taskId: string) => void;
  onReopen: (task: CompletedTaskDTO) => void;
};

/**
 * Completed task row: 36px single-line grid on desktop (matching SAVA TM's TaskRow geometry)
 * with hover Reopen action, project/list lane, assignee avatars and completion time; wraps
 * cleanly into a two-line row below 768px.
 */
export const CompletedTaskRow = memo(function CompletedTaskRow({
  task,
  statuses,
  reopening = false,
  depth = 0,
  nestedCount = 0,
  expanded = false,
  onToggleExpanded,
  onOpenTask,
  onReopen,
}: CompletedTaskRowProps) {
  const isSubtask = task.parentId !== null;
  const doneSubtasks = task.subtaskCount - task.openSubtaskCount;
  const completedTime = formatCompletedTime(task.completedAt);
  const nestedLabel = `${nestedCount} subtask${nestedCount === 1 ? "" : "s"}`;
  const toggle = {
    type: "button" as const,
    "aria-expanded": expanded,
    onClick: (e: React.MouseEvent) => {
      e.stopPropagation();
      onToggleExpanded(task.id);
    },
    // Enter/Space must press the button, not reach the row (which would open the task).
    onKeyDown: (e: React.KeyboardEvent) => e.stopPropagation(),
  };
  const Chevron = expanded ? IconChevronDown : IconChevronRight;

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={() => onOpenTask(task.id)}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onOpenTask(task.id);
        }
      }}
      className="group/row flex min-h-9 cursor-pointer items-start border-b border-divider py-2.5 hover:bg-sidebar md:h-9 md:items-center md:py-0 md:hover:-mx-2 md:hover:rounded-md md:hover:px-2"
    >
      {/* Indent under the parent above, then the desktop arrow lane (phones use the count below) */}
      {depth > 0 && <div className="shrink-0" style={{ width: depth * 20 }} />}
      <div className="hidden w-5 shrink-0 self-stretch md:flex">
        {nestedCount > 0 && (
          <button
            {...toggle}
            aria-label={`${expanded ? "Collapse" : "Expand"} ${nestedLabel}`}
            // As in the list view: a 12px glyph, a target of the full row height reaching into the gutter.
            className="relative flex w-full items-center justify-center text-muted-foreground before:absolute before:inset-y-0 before:-left-2 before:right-0 hover:text-foreground"
          >
            <Chevron className="size-3" strokeWidth={3} aria-hidden />
          </button>
        )}
      </div>

      {/* Done check */}
      <div className="mr-2.5 mt-0.5 flex size-[18px] shrink-0 items-center justify-center md:mt-0">
        <StatusGlyph status={task.status} statuses={statuses} size={16} />
      </div>

      {/* Main title + subtask/parent context + mobile meta */}
      <div className="flex min-w-0 flex-1 flex-col gap-1 pr-3 md:flex-row md:items-center md:gap-2">
        <span
          className={cn(
            "truncate text-sm leading-[18px]",
            isSubtask ? "text-body" : "text-foreground",
          )}
        >
          {task.title}
        </span>

        {nestedCount > 0 && (
          <span className="hidden shrink-0 items-center gap-1 text-xs text-muted-foreground md:inline-flex">
            <SubtaskGlyph size={12} />
            {nestedLabel}
          </span>
        )}

        {nestedCount === 0 && task.subtaskCount > 0 && (
          <span className="hidden shrink-0 items-center gap-1 text-xs text-muted-foreground md:inline-flex">
            <SubtaskGlyph size={12} />
            <span className="tabular-nums">
              {doneSubtasks}/{task.subtaskCount}
            </span>
          </span>
        )}

        {isSubtask && depth === 0 && task.parentTitle && (
          <span className="hidden max-w-[180px] shrink-0 truncate text-xs text-muted-foreground md:inline">
            in {task.parentTitle}
          </span>
        )}

        {/* Mobile meta line */}
        <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground md:hidden">
          <span
            className="size-[7px] shrink-0 rounded-[2px]"
            style={{ backgroundColor: task.projectColor }}
          />
          <span className="truncate font-medium text-foreground/80">{task.projectName}</span>
          {task.listName && (
            <>
              <span className="opacity-60">/</span>
              <span className="truncate">{task.listName}</span>
            </>
          )}
          {completedTime && (
            <>
              <span>·</span>
              <span className="tabular-nums">{completedTime}</span>
            </>
          )}
          {nestedCount > 0 && (
            <button {...toggle} className="-my-2 inline-flex items-center gap-1 py-2 font-medium text-foreground/80">
              <Chevron className="size-3" strokeWidth={3} aria-hidden />
              {nestedLabel}
            </button>
          )}
        </div>
      </div>

      {/* Desktop hover Reopen button */}
      <button
        type="button"
        disabled={reopening}
        onClick={(e) => {
          e.stopPropagation();
          onReopen(task);
        }}
        // Enter/Space must press this button, not reach the row (which would open the task).
        onKeyDown={(e) => e.stopPropagation()}
        className="mr-2.5 hidden h-6 shrink-0 items-center gap-1 rounded-md border border-input bg-background px-2 text-xs font-medium text-foreground/80 opacity-0 transition-opacity hover:bg-sidebar-accent hover:text-foreground focus-visible:opacity-100 disabled:pointer-events-none group-hover/row:opacity-100 group-focus-within/row:opacity-100 md:inline-flex"
      >
        <IconArrowBackUp className="size-3" stroke={2} aria-hidden />
        Reopen
      </button>

      {/* Desktop Project / List column */}
      <div className="hidden w-[196px] shrink-0 items-center gap-1.5 overflow-hidden pr-2 text-xs text-muted-foreground md:flex">
        <span
          className="size-[7px] shrink-0 rounded-[2px]"
          style={{ backgroundColor: task.projectColor }}
        />
        <span className="shrink-0 font-medium text-foreground/80">{task.projectName}</span>
        {task.listName && (
          <>
            <span className="opacity-60">/</span>
            <span className="truncate">{task.listName}</span>
          </>
        )}
      </div>

      {/* Assignee column */}
      <div className="flex shrink-0 items-center pt-0.5 md:w-[72px] md:pt-0">
        <AvatarStack users={task.assignees} />
      </div>

      {/* Desktop Completed time column */}
      <div className="hidden w-[84px] shrink-0 text-right text-[13px] text-muted-foreground tabular-nums md:block">
        {completedTime}
      </div>
    </div>
  );
});
