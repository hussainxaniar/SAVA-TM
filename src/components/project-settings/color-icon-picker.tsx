"use client";

import * as React from "react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

type ColorOption = { name: string; value: string };

type Props = {
  /** aria-label of the trigger button */
  label: string;
  /** classes of the trigger button */
  triggerClassName: string;
  /** what the button shows (a glyph or an icon) */
  trigger: React.ReactNode;
  colors: readonly ColorOption[];
  color: string;
  onColorChange: (value: string) => void;
  /** the "Icon" part; omitted = colors only */
  children?: React.ReactNode;
};

/**
 * One popover for picking a color (and optionally an icon). The popover stays open after a choice
 * so a color and an icon can be picked together; it closes on an outside click or Escape.
 */
export function ColorIconPicker({
  label,
  triggerClassName,
  trigger,
  colors,
  color,
  onColorChange,
  children,
}: Props) {
  return (
    <Popover>
      <PopoverTrigger
        render={
          <button
            type="button"
            aria-label={label}
            className={triggerClassName}
            // Rows drag from anywhere; keep the trigger from starting a drag.
            onPointerDown={(e) => e.stopPropagation()}
          />
        }
      >
        {trigger}
      </PopoverTrigger>
      <PopoverContent align="start" className="flex w-[300px] flex-col gap-2.5 rounded-xl p-3">
        <span className="text-xs font-medium text-muted-foreground">Color</span>
        <div role="radiogroup" aria-label="Color" className="flex gap-2 p-0.5">
          {colors.map((c) => (
            <button
              key={c.value}
              type="button"
              role="radio"
              aria-checked={color === c.value}
              aria-label={c.name}
              title={c.name}
              onClick={() => onColorChange(c.value)}
              className={
                color === c.value
                  ? "size-5 shrink-0 rounded-full ring-2 ring-offset-2 ring-offset-popover"
                  : "size-5 shrink-0 rounded-full"
              }
              style={
                color === c.value
                  ? ({ backgroundColor: c.value, "--tw-ring-color": c.value } as React.CSSProperties)
                  : { backgroundColor: c.value }
              }
            />
          ))}
        </div>
        {children && (
          <>
            <div className="h-px bg-border" />
            <span className="text-xs font-medium text-muted-foreground">Icon</span>
            {children}
          </>
        )}
      </PopoverContent>
    </Popover>
  );
}