"use client";

import { useState } from "react";
import { MAX_WIDE_BARS, type DailyPaceSummary } from "@/lib/completed";
import { cn } from "@/lib/utils";

const TRACK_MAX_PX = 62;

/**
 * Bold Daily Pace card: total completed, comparison delta pill, average/peak subtitle, and
 * vertical bars inside subtle tracks (current day highlighted in done green). With many bars (a
 * month of days) they get thin, counts hide on phones and most labels are dropped. Hovering a bar,
 * tapping it, or focusing the chart and using the arrow keys shows its date and count.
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
      ? ` · Peak ${pace.peakCount} ${pace.weekly ? "in" : "on"} ${pace.peakLabels.join(" & ")}`
      : "";

  const { buckets } = pace;
  const dense = buckets.length > MAX_WIDE_BARS;

  // By key, so the label goes away by itself when another period no longer has that bar.
  const [activeKey, setActiveKey] = useState<string | null>(null);
  const activeIndex = buckets.findIndex((b) => b.key === activeKey);
  const active = activeIndex === -1 ? null : buckets[activeIndex];
  const activePct = ((activeIndex + 0.5) / buckets.length) * 100;
  // Where the keyboard starts: today's bar, else the last one.
  const today = buckets.findIndex((b) => b.highlight);
  const startIndex = today === -1 ? buckets.length - 1 : today;

  function onKeyDown(e: React.KeyboardEvent) {
    const from = active ? activeIndex : startIndex;
    const to = { ArrowLeft: active ? from - 1 : from, ArrowRight: active ? from + 1 : from, Home: 0, End: buckets.length - 1 }[e.key];
    if (to !== undefined) {
      e.preventDefault();
      setActiveKey(buckets[Math.min(buckets.length - 1, Math.max(0, to))].key);
    } else if (e.key === "Escape") {
      setActiveKey(null);
    }
  }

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

      <div
        role="group"
        aria-label="Tasks completed per bar. Use the left and right arrow keys to read each one."
        tabIndex={0}
        onKeyDown={onKeyDown}
        onFocus={(e) => {
          if (e.currentTarget.matches(":focus-visible")) setActiveKey(buckets[startIndex].key);
        }}
        onBlur={() => setActiveKey(null)}
        onPointerLeave={(e) => {
          if (e.pointerType === "mouse") setActiveKey(null);
        }}
        className={cn(
          "relative mt-3 flex items-end rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring/50",
          dense ? "gap-[2px] sm:gap-[3px]" : "gap-2 sm:gap-2.5",
        )}
      >
        {/* Sits on the row of counts; shifting it by its own share keeps it inside the card at both ends. */}
        <div aria-live="polite" className="pointer-events-none absolute inset-x-0 -top-1.5 z-10 h-6">
          {active && (
            <div
              className="absolute flex h-6 items-center gap-1.5 whitespace-nowrap rounded-md border border-border bg-popover px-2 text-xs text-popover-foreground shadow-md"
              style={{ left: `${activePct}%`, transform: `translateX(-${activePct}%)` }}
            >
              <span className="text-muted-foreground">{active.dateLabel}</span>
              <span className="font-semibold tabular-nums">
                {active.future ? "Still to come" : `${active.count} task${active.count === 1 ? "" : "s"}`}
              </span>
            </div>
          )}
        </div>
        {buckets.map((bucket) => {
          const isActive = bucket === active;
          const empty = bucket.count === 0;
          const barHeight =
            empty || pace.maxCount === 0
              ? 4
              : Math.max(12, Math.round((bucket.count / pace.maxCount) * TRACK_MAX_PX));

          return (
            <div
              key={bucket.key}
              onPointerEnter={(e) => {
                if (e.pointerType === "mouse") setActiveKey(bucket.key);
              }}
              // Touch has no hover: a tap shows the label, a second tap (or one elsewhere) hides it.
              onClick={(e) => {
                if ((e.nativeEvent as PointerEvent).pointerType !== "mouse") setActiveKey(isActive ? null : bucket.key);
              }}
              className={cn(
                "flex h-[112px] min-w-0 flex-1 flex-col items-center justify-end gap-1.5",
                bucket.future && !isActive && "opacity-40",
              )}
            >
              <span
                className={cn(
                  "h-[14px] leading-[14px] tabular-nums",
                  dense ? "text-[10px] max-sm:hidden" : "text-xs",
                  bucket.highlight
                    ? "font-bold text-done"
                    : empty
                      ? "font-medium text-muted-foreground"
                      : "font-semibold text-foreground/80",
                )}
              >
                {bucket.future || (dense && empty) ? "" : bucket.count}
              </span>
              <div className={cn(
                  "flex h-[68px] w-full max-w-[34px] items-end justify-center transition-colors",
                  isActive ? "bg-foreground/20" : "bg-sidebar",
                  dense ? "rounded-[3px] py-[3px]" : "rounded-md p-[3px]",
                )}>
                <div
                  className={cn(
                    "w-full transition-all duration-200",
                    dense ? "rounded-[3px]" : "rounded-[4px]",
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
                  "h-[14px] text-[11px] leading-[14px]",
                  dense ? "whitespace-nowrap" : "max-w-full truncate",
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
