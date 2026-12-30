import { useSyncExternalStore } from "react";

const noopSubscribe = () => () => {};
const isApple = () => /Mac|iPhone|iPad|iPod/.test(navigator.userAgent);

/**
 * The search shortcut as it is written on this computer: ⌘K on Apple devices, Ctrl K elsewhere.
 * The server cannot know the system, so it renders Ctrl K and a Mac corrects it after hydration.
 */
export function useSearchShortcutLabel(): string {
  return useSyncExternalStore(noopSubscribe, isApple, () => false) ? "⌘K" : "Ctrl K";
}
