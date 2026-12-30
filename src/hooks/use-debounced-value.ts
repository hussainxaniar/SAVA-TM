"use client";

import { useEffect, useState } from "react";

/**
 * Shared debounce hook: returns a copy of `value` that updates `delayMs` milliseconds after the
 * last change. Defaults to 200 ms for search inputs and other live filters.
 */
export function useDebouncedValue<T>(value: T, delayMs = 200): T {
  const [debounced, setDebounced] = useState<T>(value);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebounced(value);
    }, delayMs);
    return () => window.clearTimeout(timer);
  }, [value, delayMs]);

  return debounced;
}
