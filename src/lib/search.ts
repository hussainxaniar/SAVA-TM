import type { StatusDTO } from "@/server/services/types";

/*
 * Pure helpers for Task Search (global ⌘K modal + dedicated project search page):
 * query tokenization, relevance scoring, title highlight splitting, grouping and URL builders.
 * No React or DB dependencies so every rule is unit-tested cleanly.
 */

/** Opens the global ⌘K search modal mounted in the space layout. */
export const GLOBAL_SEARCH_EVENT = "sava:global-search";

export function requestGlobalSearch(): void {
  window.dispatchEvent(new CustomEvent(GLOBAL_SEARCH_EVENT));
}

/**
 * Hands a new search to the project search page that is already open. Its filters live in
 * component state (and are written to the URL), so navigating to itself would be ignored.
 */
export const PROJECT_SEARCH_EVENT = "sava:project-search";

export type ProjectSearchRequest = { query: string; includeCompleted: boolean };

export function requestProjectSearch(detail: ProjectSearchRequest): void {
  window.dispatchEvent(new CustomEvent<ProjectSearchRequest>(PROJECT_SEARCH_EVENT, { detail }));
}

export const MAX_SEARCH_QUERY_LEN = 200;
export const MAX_SEARCH_TOKENS = 8;
export const DEFAULT_PER_PROJECT_LIMIT = 10;

export type SearchGroupBy = "status" | "list" | "none";

/**
 * Splits a raw search query into unique, lowercased, non-empty word tokens.
 * Multiple words are matched with AND semantics (every token must appear in the task title).
 */
export function tokenizeSearchQuery(raw: string): string[] {
  const cleaned = raw.trim().slice(0, MAX_SEARCH_QUERY_LEN);
  if (!cleaned) return [];
  const seen = new Set<string>();
  const tokens: string[] = [];
  for (const part of cleaned.split(/\s+/)) {
    const lower = part.toLowerCase();
    if (!lower || seen.has(lower)) continue;
    seen.add(lower);
    tokens.push(lower);
    if (tokens.length >= MAX_SEARCH_TOKENS) break;
  }
  return tokens;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Relevance score for a matching task title against a query (higher = better match):
 * - Exact title match > prefix match > whole phrase at word boundary > whole phrase substring
 * - Per-token word-boundary hits beat mid-word hits
 * - Shorter titles get a modest tie-breaker so concise hits surface above verbose ones
 */
export function scoreTitleMatch(title: string, query: string): number {
  const q = query.trim().toLowerCase().replace(/\s+/g, " ");
  if (!q) return 0;
  const lower = title.trim().toLowerCase();
  if (!lower) return 0;

  let score = 0;
  if (lower === q) {
    score += 1000;
  } else if (lower.startsWith(q)) {
    score += 700;
  } else {
    const phraseIndex = lower.indexOf(q);
    if (phraseIndex !== -1) {
      const boundary = phraseIndex === 0 || /[\s\-_/([:"'.,]/.test(lower[phraseIndex - 1]);
      score += boundary ? 560 : 420;
    }
  }

  const tokens = tokenizeSearchQuery(q);
  for (const token of tokens) {
    const idx = lower.indexOf(token);
    if (idx === -1) continue;
    const atBoundary = new RegExp(`(?:^|[\\s\\-_/([:"'.,])${escapeRegExp(token)}`, "i").test(lower);
    score += atBoundary ? 60 : 25;
    if (idx === 0) score += 20;
  }

  // Modest conciseness tie-breaker (0..80)
  score += Math.max(0, 80 - Math.min(80, lower.length));
  return score;
}

export type HighlightSegment = {
  text: string;
  match: boolean;
};

/**
 * Splits `title` into plain and matched segments for highlighting search terms in the UI.
 * Longer tokens are matched first so overlapping substrings highlight cleanly without gaps.
 */
export function splitTitleHighlights(title: string, query: string): HighlightSegment[] {
  const tokens = tokenizeSearchQuery(query);
  if (tokens.length === 0 || title.length === 0) {
    return [{ text: title, match: false }];
  }
  const ordered = [...tokens].sort((a, b) => b.length - a.length);
  const re = new RegExp(`(${ordered.map(escapeRegExp).join("|")})`, "gi");
  const parts = title.split(re).filter((part) => part.length > 0);
  if (parts.length === 0) return [{ text: title, match: false }];

  return parts.map((part) => ({
    text: part,
    match: ordered.some((t) => part.toLowerCase() === t),
  }));
}

export type GroupableProjectSearchTask = {
  id: string;
  homeListId: string;
  listName: string;
  listIcon: string | null;
  status: StatusDTO;
};

export type ProjectSearchGroup<T extends GroupableProjectSearchTask> = {
  key: string;
  kind: "status" | "list" | "all";
  label: string;
  status?: StatusDTO;
  listIcon?: string | null;
  tasks: T[];
};

/**
 * Groups project-search matches by Status (default, in project status order), List (in project
 * list order), or None (single flat list). Preserves relevance order within each group.
 */
export function groupProjectSearchTasks<T extends GroupableProjectSearchTask>(
  tasks: readonly T[],
  statuses: readonly StatusDTO[],
  lists: readonly { id: string; name: string; icon: string | null }[],
  groupBy: SearchGroupBy,
): ProjectSearchGroup<T>[] {
  if (tasks.length === 0) return [];

  if (groupBy === "none") {
    return [
      {
        key: "all",
        kind: "all",
        label: "All matches",
        tasks: [...tasks],
      },
    ];
  }

  if (groupBy === "list") {
    const byList = new Map<string, T[]>();
    for (const task of tasks) {
      const bucket = byList.get(task.homeListId);
      if (bucket) bucket.push(task);
      else byList.set(task.homeListId, [task]);
    }
    const groups: ProjectSearchGroup<T>[] = [];
    const visited = new Set<string>();
    for (const list of lists) {
      const bucket = byList.get(list.id);
      if (!bucket || bucket.length === 0) continue;
      visited.add(list.id);
      groups.push({
        key: `list:${list.id}`,
        kind: "list",
        label: list.name,
        listIcon: list.icon,
        tasks: bucket,
      });
    }
    for (const [listId, bucket] of byList) {
      if (visited.has(listId) || bucket.length === 0) continue;
      groups.push({
        key: `list:${listId}`,
        kind: "list",
        label: bucket[0].listName || "List",
        listIcon: bucket[0].listIcon,
        tasks: bucket,
      });
    }
    return groups;
  }

  // Default: Status (in project status position order)
  const byStatus = new Map<string, T[]>();
  for (const task of tasks) {
    const bucket = byStatus.get(task.status.id);
    if (bucket) bucket.push(task);
    else byStatus.set(task.status.id, [task]);
  }
  const groups: ProjectSearchGroup<T>[] = [];
  const visited = new Set<string>();
  for (const status of statuses) {
    const bucket = byStatus.get(status.id);
    if (!bucket || bucket.length === 0) continue;
    visited.add(status.id);
    groups.push({
      key: `status:${status.id}`,
      kind: "status",
      label: status.name,
      status,
      tasks: bucket,
    });
  }
  for (const [statusId, bucket] of byStatus) {
    if (visited.has(statusId) || bucket.length === 0) continue;
    groups.push({
      key: `status:${statusId}`,
      kind: "status",
      label: bucket[0].status.name,
      status: bucket[0].status,
      tasks: bucket,
    });
  }
  return groups;
}

/** Builds the URL for a project's dedicated search view with query & optional completed flag. */
export function projectSearchHref(
  spaceId: string,
  projectId: string,
  query: string,
  opts: { includeCompleted?: boolean; listId?: string | null } = {},
): string {
  const params = new URLSearchParams();
  const trimmed = query.trim();
  if (trimmed) params.set("q", trimmed);
  if (opts.includeCompleted) params.set("completed", "1");
  if (opts.listId) params.set("list", opts.listId);
  const qs = params.toString();
  return `/s/${spaceId}/p/${projectId}/search${qs ? `?${qs}` : ""}`;
}
