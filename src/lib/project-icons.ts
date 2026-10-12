/*
 * The icons a project can use (I-25). The key is what is stored in Project.icon; the registry in
 * src/components/project-icon.tsx maps keys to *filled* Tabler icons, drawn in the project's color,
 * so a project never looks like a list or a document (those use outlined icons). null or an unknown
 * value (an emoji from before I-25) shows the default. The server validates against PROJECT_ICON_KEYS.
 */
export const PROJECT_ICON_KEYS = [
  "folder", "briefcase", "star", "heart", "bolt", "flag", "home", "bulb",
  "bookmark", "bell", "palette", "flask", "bug", "book", "diamond", "crown",
  "compass", "world", "cart", "trophy", "flame", "leaf", "puzzle", "camera",
] as const;

export type ProjectIconKey = (typeof PROJECT_ICON_KEYS)[number];

export const DEFAULT_PROJECT_ICON: ProjectIconKey = "folder";

export const PROJECT_ICON_LABELS: Record<ProjectIconKey, string> = {
  folder: "Folder", briefcase: "Briefcase", star: "Star", heart: "Heart", bolt: "Bolt", flag: "Flag", home: "Home", bulb: "Light bulb",
  bookmark: "Bookmark", bell: "Bell", palette: "Palette", flask: "Flask", bug: "Bug", book: "Book", diamond: "Diamond", crown: "Crown",
  compass: "Compass", world: "World", cart: "Cart", trophy: "Trophy", flame: "Flame", leaf: "Leaf", puzzle: "Puzzle", camera: "Camera",
};

export const isProjectIconKey = (value: unknown): value is ProjectIconKey =>
  typeof value === "string" && (PROJECT_ICON_KEYS as readonly string[]).includes(value);

/** The key to draw for a stored value. */
export const projectIconKey = (value: unknown): ProjectIconKey => (isProjectIconKey(value) ? value : DEFAULT_PROJECT_ICON);
