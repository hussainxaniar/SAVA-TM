"use client";

import type { DailyPaceSummary } from "@/lib/completed";
import { cn } from "@/lib/utils";

const TRACK_MAX_PX = 62;

/**
 * Bold Daily Pace card: total completed, comparison delta pill, average/peak subtitle, and
 * wide vertical bars inside subtle tracks (current day highlighted in done green).
 */
export function DailyPaceCard({
  total,
  totalLabel,
  pace,
  caption,
}: {
  total: number;
  /** Under the total: "done", or the day it covers when the chart shows more days than that. */
  totalLabel: string;
  pace: DailyPaceSummary;
  /** Optional override caption (e.g. "Last 7 days" when viewing Today). */
  caption?: string;
}) {
  const peakText =
    pace.peakCount > 0 && pace.peakLabels.length > 0
      ? ` · Peak ${pace.peakCount} on ${pace.peakLabels.join(" & ")}`
      : "";

  return (
    <section className="flex flex-col justify-between rounded-lg border border-border bg-background px-[18px] py-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-sm font-semibold text-foreground">Daily pace</h2>
            {pace.deltaLabel && (
              <span
                className={cn(
                  "inline-flex h-[22px] items-center rounded-full px-2 text-[11px] font-semibold tabular-nums",
                  pace.deltaPositive
                    ? "bg-done/15 text-done"
                    : "bg-pill text-muted-foreground",
                )}
              >
                {pace.deltaLabel}
              </span>
            )}
          </div>
          <p className="mt-0.5 text-xs text-muted-foreground tabular-nums">
            {caption ? `${caption} · ` : ""}
            Avg {pace.avgPerDay.toFixed(1)} tasks / day{peakText}
          </p>
        </div>
        <div className="shrink-0 text-right">
          <div className="text-2xl font-bold leading-[26px] tracking-[-0.02em] text-foreground tabular-nums">
            {total}
          </div>
          <div className="text-[11px] leading-[14px] text-muted-foreground">{totalLabel}</div>
        </div>
      </div>

      <div className="mt-3 flex items-end gap-2 sm:gap-2.5">
        {pace.buckets.map((bucket) => {
          const empty = bucket.count === 0;
          const barHeight =
            empty || pace.maxCount === 0
              ? 4
              : Math.max(12, Math.round((bucket.count / pace.maxCount) * TRACK_MAX_PX));

          return (
            <div
              key={bucket.key}
              title={bucket.tooltip}
              className="flex h-[112px] min-w-0 flex-1 flex-col items-center justify-end gap-1.5"
            >
              <span
                className={cn(
                  "text-xs leading-[14px] tabular-nums",
                  bucket.highlight
                    ? "font-bold text-done"
                    : empty
                      ? "font-medium text-muted-foreground"
                      : "font-semibold text-foreground/80",
                )}
              >
                {bucket.count}
              </span>
              <div className="flex h-[68px] w-full max-w-[34px] items-end justify-center rounded-md bg-sidebar p-[3px]">
                <div
                  className={cn(
                    "w-full rounded-[4px] transition-all duration-200",
                    bucket.highlight
                      ? "bg-done"
                      : empty
                        ? "bg-border"
                        : "bg-primary",
                  )}
                  style={{ height: `${barHeight}px` }}
                />
              </div>
              <span
                className={cn(
                  "truncate text-[11px] leading-[14px]",
                  bucket.highlight ? "font-bold text-done" : "font-medium text-muted-foreground",
                )}
              >
                {bucket.label}
              </span>
            </div>
          );
        })}
      </div>
    </section>
  );
}
