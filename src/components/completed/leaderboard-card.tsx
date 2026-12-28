"use client";

import { IconTrophy } from "@tabler/icons-react";
import { Avatar } from "@/components/tasks/avatar-stack";
import type { LeaderboardSummary } from "@/lib/completed";
import { cn } from "@/lib/utils";

/**
 * Team Leaderboard card: ranks space members by completed tasks in the active period with
 * proportional progress bars and click-to-filter support.
 */
export function LeaderboardCard({
  leaderboard,
  periodLabel,
  memberCount,
  selectedAssigneeId,
  onSelectAssignee,
}: {
  leaderboard: LeaderboardSummary;
  periodLabel: string;
  memberCount: number;
  selectedAssigneeId: string | null;
  onSelectAssignee: (userId: string | null) => void;
}) {
  return (
    <section className="flex flex-col rounded-lg border border-border bg-background px-[18px] py-4">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <IconTrophy className="size-[15px] shrink-0 text-done" stroke={2} aria-hidden />
            <h2 className="text-sm font-semibold text-foreground">Leaderboard</h2>
          </div>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Ranked by tasks completed · {memberCount} member{memberCount === 1 ? "" : "s"}
          </p>
        </div>
        <span className="shrink-0 pt-0.5 text-[11px] font-semibold text-muted-foreground">
          {periodLabel}
        </span>
      </div>

      {leaderboard.entries.length === 0 ? (
        <div className="flex flex-1 items-center justify-center py-8 text-center">
          <p className="text-[13px] text-muted-foreground">
            No tasks completed in this period yet.
          </p>
        </div>
      ) : (
        <div className="mt-3.5 flex flex-col gap-2">
          {leaderboard.entries.slice(0, 5).map((entry) => {
            const first = entry.rank === 1;
            const active = selectedAssigneeId === entry.user.id;
            return (
              <button
                key={entry.user.id}
                type="button"
                aria-pressed={active}
                onClick={() => onSelectAssignee(active ? null : entry.user.id)}
                className={cn(
                  "flex h-9 w-full items-center gap-2.5 rounded-md px-2.5 text-left transition-colors hover:bg-sidebar",
                  first && "bg-sidebar",
                  active && "ring-1 ring-primary/40",
                )}
              >
                <span
                  className={cn(
                    "flex size-5 shrink-0 items-center justify-center rounded-full text-[11px] font-bold tabular-nums",
                    first ? "bg-done/15 text-done" : "bg-pill text-muted-foreground",
                  )}
                >
                  {entry.rank}
                </span>
                <Avatar user={entry.user} className="size-6 text-[11px]" />
                <div className="flex min-w-0 flex-1 flex-col gap-1">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="truncate text-[13px] font-semibold leading-[15px] text-foreground">
                      {entry.user.name}
                    </span>
                    <span className="shrink-0 text-[11px] leading-[14px] text-muted-foreground tabular-nums">
                      {entry.sharePct}% of all
                    </span>
                  </div>
                  <div className="h-[5px] w-full overflow-hidden rounded-full bg-pill">
                    <div
                      className={cn(
                        "h-full rounded-full transition-all duration-200",
                        first ? "bg-done" : "bg-primary",
                      )}
                      style={{ width: `${entry.barPct}%` }}
                    />
                  </div>
                </div>
                <span
                  className={cn(
                    "min-w-[48px] shrink-0 whitespace-nowrap text-right text-sm font-bold tabular-nums",
                    first ? "text-done" : "text-foreground",
                  )}
                >
                  {entry.count}{" "}
                  <span className="text-[11px] font-medium text-muted-foreground">
                    task{entry.count === 1 ? "" : "s"}
                  </span>
                </span>
              </button>
            );
          })}
          {leaderboard.uncreditedCount > 0 && (
            <p className="px-2.5 pt-1 text-[11px] text-muted-foreground">
              + {leaderboard.uncreditedCount} task
              {leaderboard.uncreditedCount === 1 ? "" : "s"} that count for nobody
            </p>
          )}
        </div>
      )}
    </section>
  );
}
