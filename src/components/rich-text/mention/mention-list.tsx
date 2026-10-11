"use client";

import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from "react";
import type { SuggestionProps } from "@tiptap/suggestion";
import { Avatar } from "@/components/tasks/avatar-stack";
import { cn } from "@/lib/utils";
import type { UserLite } from "@/server/services/types";

/*
 * The "@" menu's controller (Section 18): which member is highlighted and the keys. ArrowUp /
 * ArrowDown move (wrapping), Enter or Tab pick, the mouse hovers and clicks through the list.
 * The extension calls `onKeyDown` for every key while the menu is open; returning true keeps the
 * key from reaching the editor (so Enter picks a member instead of sending a comment). With no
 * results Enter is left to the editor; the frame hides itself when nobody matches.
 */

export type MentionListHandle = { onKeyDown: (event: KeyboardEvent) => boolean };

export const MentionList = forwardRef<MentionListHandle, SuggestionProps<UserLite>>(function MentionList(
  { items, command },
  ref,
) {
  const [index, setIndex] = useState(0);
  // A new result list starts at its first item (derived during render, like the other pickers).
  const signature = items.map((i) => i.id).join(",");
  const [seen, setSeen] = useState(signature);
  if (seen !== signature) {
    setSeen(signature);
    setIndex(0);
  }
  const safeIndex = Math.min(index, Math.max(items.length - 1, 0));

  const selectedRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    selectedRef.current?.scrollIntoView({ block: "nearest" });
  }, [safeIndex]);

  useImperativeHandle(
    ref,
    () => ({
      onKeyDown(event) {
        if (items.length === 0) return false;
        if (event.key === "ArrowDown") {
          setIndex((safeIndex + 1) % items.length);
          return true;
        }
        if (event.key === "ArrowUp") {
          setIndex((safeIndex - 1 + items.length) % items.length);
          return true;
        }
        if (event.key === "Enter" || event.key === "Tab") {
          command(items[safeIndex]);
          return true;
        }
        return false;
      },
    }),
    [items, safeIndex, command],
  );

  if (items.length === 0) return null;
  return (
    <div role="listbox" aria-label="Mention someone" className="flex flex-col">
      {items.map((m, i) => {
        const selected = i === safeIndex;
        return (
          <button
            key={m.id}
            ref={selected ? selectedRef : undefined}
            type="button"
            role="option"
            aria-selected={selected}
            onMouseEnter={() => setIndex(i)}
            onClick={() => command(items[i])}
            className={cn(
              "flex h-9 w-full items-center gap-2 rounded-md px-2 text-left text-sm max-md:h-11",
              selected && "bg-selected text-selected-foreground",
            )}
          >
            <Avatar user={m} className="size-6 shrink-0 text-[10px]" />
            <span className="min-w-0 flex-1 truncate">{m.name}</span>
          </button>
        );
      })}
    </div>
  );
});