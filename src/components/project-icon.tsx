import type { ComponentType } from "react";
import {
  IconBellFilled,
  IconBoltFilled,
  IconBookFilled,
  IconBookmarkFilled,
  IconBriefcaseFilled,
  IconBugFilled,
  IconBulbFilled,
  IconCameraFilled,
  IconCompassFilled,
  IconCrownFilled,
  IconDiamondFilled,
  IconFlagFilled,
  IconFlameFilled,
  IconFlaskFilled,
  IconFolderFilled,
  IconHeartFilled,
  IconHomeFilled,
  IconLeafFilled,
  IconPaletteFilled,
  IconPuzzleFilled,
  IconShoppingCartFilled,
  IconStarFilled,
  IconTrophyFilled,
  IconWorldFilled,
} from "@tabler/icons-react";
import { projectIconKey, type ProjectIconKey } from "@/lib/project-icons";
import { cn } from "@/lib/utils";

export const PROJECT_ICON_COMPONENTS: Record<ProjectIconKey, ComponentType<{ className?: string; style?: React.CSSProperties }>> = {
  folder: IconFolderFilled,
  briefcase: IconBriefcaseFilled,
  star: IconStarFilled,
  heart: IconHeartFilled,
  bolt: IconBoltFilled,
  flag: IconFlagFilled,
  home: IconHomeFilled,
  bulb: IconBulbFilled,
  bookmark: IconBookmarkFilled,
  bell: IconBellFilled,
  palette: IconPaletteFilled,
  flask: IconFlaskFilled,
  bug: IconBugFilled,
  book: IconBookFilled,
  diamond: IconDiamondFilled,
  crown: IconCrownFilled,
  compass: IconCompassFilled,
  world: IconWorldFilled,
  cart: IconShoppingCartFilled,
  trophy: IconTrophyFilled,
  flame: IconFlameFilled,
  leaf: IconLeafFilled,
  puzzle: IconPuzzleFilled,
  camera: IconCameraFilled,
};

/**
 * A project's icon: the filled Tabler icon for its Project.icon key (the folder when none is chosen),
 * drawn in the project's color. Size comes from `className` (default 16px).
 */
export function ProjectIcon({ icon, color, className }: { icon: string | null | undefined; color: string; className?: string }) {
  const Icon = PROJECT_ICON_COMPONENTS[projectIconKey(icon)];
  return <Icon aria-hidden className={cn("size-4 shrink-0", className)} style={{ color }} />;
}
