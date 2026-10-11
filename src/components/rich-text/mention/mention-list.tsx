"use client";

import { forwardRef, useImperativeHandle } from "react";
import type { SuggestionProps } from "@tiptap/suggestion";
import type { UserLite } from "@/server/services/types";

/*
 * PLACEHOLDER written by the architect so the extension compiles. Ticket I-26a replaces the body
 * of this component; the exported names and the handle's shape must stay.
 */

export type MentionListHandle = { onKeyDown: (event: KeyboardEvent) => boolean };

export const MentionList = forwardRef<MentionListHandle, SuggestionProps<UserLite>>(function MentionList({ items, command }, ref) {
  useImperativeHandle(ref, () => ({ onKeyDown: () => false }), []);
  return (
    <div>
      {items.map((m) => (
        <button key={m.id} type="button" onClick={() => command(m)} className="block w-full px-2 py-1 text-left text-sm">
          {m.name}
        </button>
      ))}
    </div>
  );
});
