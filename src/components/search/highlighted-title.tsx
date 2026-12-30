"use client";

import { useMemo } from "react";
import { splitTitleHighlights } from "@/lib/search";
import { cn } from "@/lib/utils";

/**
 * Renders a task title with matched search words highlighted using SAVA TM's selection tokens.
 * Inside an already-selected command-palette row, flips the highlight pill to `bg-background`
 * so the match stays legible against the tinted row.
 */
export function HighlightedTitle({
  title,
  query,
  selected = false,
  className,
}: {
  title: string;
  query: string;
  selected?: boolean;
  className?: string;
}) {
  const segments = useMemo(() => splitTitleHighlights(title, query), [title, query]);

  return (
    <span className={className}>
      {segments.map((seg, i) =>
        seg.match ? (
          <mark
            key={i}
            className={cn(
              "rounded-[3px] px-0.5 font-semibold text-selected-foreground",
              selected ? "bg-background" : "bg-selected",
            )}
          >
            {seg.text}
          </mark>
        ) : (
          <span key={i}>{seg.text}</span>
        ),
      )}
    </span>
  );
}
