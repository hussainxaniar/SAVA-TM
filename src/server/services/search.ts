import type { Prisma } from "@prisma/client";
import {
  DEFAULT_PER_PROJECT_LIMIT,
  scoreTitleMatch,
  tokenizeSearchQuery,
} from "@/lib/search";
import { db } from "../db";
import { AppError } from "../errors";
import { requireMember, spaceIdOfProject } from "../guards";
import { toStatusDTO } from "./statuses";
import { loadTaskRows } from "./task-rows";
import type { Ctx, StatusDTO, TaskRowDTO } from "./types";

/*
 * Task title search services:
 * - searchSpaceTasks: global ⌘K command palette search across a space, filterable by project,
 *   open-only by default, capped to `perProjectLimit` (default 10) per project with exact counts
 *   so capped projects render a "Show all N results in <Project>" redirect row.
 * - searchProjectTasks: dedicated project search page (/s/[spaceId]/p/[projectId]/search) with
 *   relevance sorting, per-list counts, open/completed counts, and native project statuses.
 *
 * Title filters compile to PostgreSQL `ILIKE '%token%'` clauses backed by the partial GIN trigram
 * index `Task_title_trgm_idx` (`USING GIN ("title" gin_trgm_ops) WHERE "deletedAt" IS NULL`).
 */

const CANDIDATE_SCAN_CAP = 2_000;
const PROJECT_RESULTS_CAP = 250;
const MAX_PER_PROJECT_LIMIT = 50;

export type SearchTaskDTO = TaskRowDTO & {
  projectId: string;
  projectName: string;
  projectColor: string;
  projectIcon: string | null;
  listName: string;
  listIcon: string | null;
};

export type GlobalSearchProjectCountDTO = {
  id: string;
  name: string;
  color: string;
  icon: string | null;
  matchCount: number;
};

export type GlobalSearchGroupDTO = {
  project: {
    id: string;
    name: string;
    color: string;
    icon: string | null;
  };
  /** Total matching tasks in this project (for the active open/completed mode). */
  totalCount: number;
  /** True when `totalCount > tasks.length`, signaling the UI to render a "Show all" row. */
  hasMore: boolean;
  tasks: SearchTaskDTO[];
};

export type GlobalSearchResultDTO = {
  query: string;
  includeCompleted: boolean;
  /** Total matches across the entire space (for the active open/completed mode). */
  totalMatches: number;
  /** Total completed matches across the space (for the selected project or all projects). */
  totalCompletedMatches: number;
  projects: GlobalSearchProjectCountDTO[];
  groups: GlobalSearchGroupDTO[];
  statusesByProject: Record<string, StatusDTO[]>;
};

export type SearchSpaceTasksInput = {
  spaceId: string;
  query: string;
  projectId?: string | null;
  includeCompleted?: boolean;
  perProjectLimit?: number;
};

export type ProjectSearchListCountDTO = {
  id: string;
  name: string;
  icon: string | null;
  matchCount: number;
};

export type ProjectSearchHeaderDTO = {
  id: string;
  spaceId: string;
  name: string;
  color: string;
  icon: string | null;
  lists: { id: string; name: string; icon: string | null }[];
  statuses: StatusDTO[];
};

export type ProjectSearchResultDTO = {
  query: string;
  includeCompleted: boolean;
  project: {
    id: string;
    spaceId: string;
    name: string;
    color: string;
    icon: string | null;
  };
  lists: ProjectSearchListCountDTO[];
  statuses: StatusDTO[];
  totalOpenMatches: number;
  totalCompletedMatches: number;
  /** Matches for the current list and completed filters. More than `tasks.length` past the cap. */
  totalMatches: number;
  tasks: SearchTaskDTO[];
};

export type SearchProjectTasksInput = {
  projectId: string;
  query: string;
  listId?: string | null;
  includeCompleted?: boolean;
};

type CandidateRow = {
  id: string;
  title: string;
  projectId: string;
  homeListId: string;
  completedAt: Date | null;
  updatedAt: Date;
};

/** Prisma passes `contains` to ILIKE as written, so `_` and `%` would act as wildcards. */
function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, "\\$&");
}

function titleWhere(tokens: readonly string[]): Prisma.TaskWhereInput {
  return {
    AND: tokens.map((token) => ({
      title: { contains: escapeLike(token), mode: "insensitive" as const },
    })),
  };
}

function rankCandidates(candidates: readonly CandidateRow[], query: string): CandidateRow[] {
  const scores = new Map<string, number>();
  for (const c of candidates) {
    scores.set(c.id, scoreTitleMatch(c.title, query));
  }
  return [...candidates].sort((a, b) => {
    const scoreDiff = (scores.get(b.id) ?? 0) - (scores.get(a.id) ?? 0);
    if (scoreDiff !== 0) return scoreDiff;
    // Open tasks before completed tasks when scores tie
    const aDone = a.completedAt !== null ? 1 : 0;
    const bDone = b.completedAt !== null ? 1 : 0;
    if (aDone !== bDone) return aDone - bDone;
    return b.updatedAt.getTime() - a.updatedAt.getTime() || a.title.localeCompare(b.title);
  });
}

/**
 * Lightweight project metadata for the `/s/[spaceId]/p/[projectId]/search` page header so
 * the initial shell paints cleanly even before a query is typed.
 */
export async function getProjectSearchHeader(
  ctx: Ctx,
  input: { projectId: string },
): Promise<ProjectSearchHeaderDTO> {
  const spaceId = await spaceIdOfProject(input.projectId);
  await requireMember(ctx.userId, spaceId);

  const project = await db.project.findFirst({
    where: { id: input.projectId, archivedAt: null },
    select: {
      id: true,
      spaceId: true,
      name: true,
      color: true,
      icon: true,
      lists: {
        where: { archivedAt: null },
        orderBy: { position: "asc" },
        select: { id: true, name: true, icon: true },
      },
      statuses: {
        orderBy: { position: "asc" },
      },
    },
  });

  if (!project) throw new AppError("NOT_FOUND", "Project not found");

  return {
    id: project.id,
    spaceId: project.spaceId,
    name: project.name,
    color: project.color,
    icon: project.icon,
    lists: project.lists,
    statuses: project.statuses.map(toStatusDTO),
  };
}

/**
 * Global task title search across a space (⌘K modal).
 * - Excludes completed tasks by default (`includeCompleted = false`).
 * - Always returns live match counts for every active project so the scrollable project filter
 *   row stays accurate even while scoped to one project.
 * - Caps hydrated task rows to `perProjectLimit` (default 10) per project and marks `hasMore`
 *   when a project has additional matches.
 */
export async function searchSpaceTasks(
  ctx: Ctx,
  input: SearchSpaceTasksInput,
): Promise<GlobalSearchResultDTO> {
  await requireMember(ctx.userId, input.spaceId);

  const query = input.query.trim();
  const includeCompleted = input.includeCompleted ?? false;
  const perProjectLimit = Math.min(
    MAX_PER_PROJECT_LIMIT,
    Math.max(1, Math.floor(input.perProjectLimit ?? DEFAULT_PER_PROJECT_LIMIT)),
  );
  const tokens = tokenizeSearchQuery(query);

  const projects = await db.project.findMany({
    where: { spaceId: input.spaceId, archivedAt: null },
    orderBy: { position: "asc" },
    select: {
      id: true,
      name: true,
      color: true,
      icon: true,
      statuses: { orderBy: { position: "asc" } },
    },
  });

  const statusesByProject = Object.fromEntries(
    projects.map((p) => [p.id, p.statuses.map(toStatusDTO)]),
  );

  if (tokens.length === 0) {
    return {
      query,
      includeCompleted,
      totalMatches: 0,
      totalCompletedMatches: 0,
      projects: projects.map(({ id, name, color, icon }) => ({
        id,
        name,
        color,
        icon,
        matchCount: 0,
      })),
      groups: [],
      statusesByProject,
    };
  }

  const candidates = await db.task.findMany({
    where: {
      spaceId: input.spaceId,
      deletedAt: null,
      project: { archivedAt: null },
      homeList: { archivedAt: null },
      ...titleWhere(tokens),
    },
    select: {
      id: true,
      title: true,
      projectId: true,
      homeListId: true,
      completedAt: true,
      updatedAt: true,
    },
    orderBy: { updatedAt: "desc" },
    take: CANDIDATE_SCAN_CAP,
  });

  const visibleCandidates = includeCompleted
    ? candidates
    : candidates.filter((c) => c.completedAt === null);

  const totalCompletedMatches = candidates.filter((c) => {
    if (c.completedAt === null) return false;
    if (input.projectId && c.projectId !== input.projectId) return false;
    return true;
  }).length;

  const byProject = new Map<string, CandidateRow[]>();
  for (const c of visibleCandidates) {
    const bucket = byProject.get(c.projectId);
    if (bucket) bucket.push(c);
    else byProject.set(c.projectId, [c]);
  }

  const projectCounts: GlobalSearchProjectCountDTO[] = projects.map((p) => ({
    id: p.id,
    name: p.name,
    color: p.color,
    icon: p.icon,
    matchCount: byProject.get(p.id)?.length ?? 0,
  }));

  const targetProjects = input.projectId
    ? projects.filter((p) => p.id === input.projectId)
    : projects;

  const rankedByProject = new Map<string, { total: number; top: CandidateRow[] }>();
  const topIds: string[] = [];

  for (const project of targetProjects) {
    const list = byProject.get(project.id);
    if (!list || list.length === 0) continue;
    const ranked = rankCandidates(list, query);
    const top = ranked.slice(0, perProjectLimit);
    rankedByProject.set(project.id, { total: ranked.length, top });
    for (const item of top) topIds.push(item.id);
  }

  if (topIds.length === 0) {
    return {
      query,
      includeCompleted,
      totalMatches: visibleCandidates.length,
      totalCompletedMatches,
      projects: projectCounts,
      groups: [],
      statusesByProject,
    };
  }

  const { rows, records } = await loadTaskRows(db, { id: { in: topIds } });
  const listIds = [...new Set(records.map((r) => r.homeListId))];
  const lists =
    listIds.length > 0
      ? await db.list.findMany({
          where: { id: { in: listIds } },
          select: { id: true, name: true, icon: true },
        })
      : [];

  const rowById = new Map(rows.map((r) => [r.id, r]));
  const projectById = new Map(projects.map((p) => [p.id, p]));
  const listById = new Map(lists.map((l) => [l.id, l]));

  const groups: GlobalSearchGroupDTO[] = [];
  for (const project of targetProjects) {
    const entry = rankedByProject.get(project.id);
    if (!entry) continue;
    const projMeta = projectById.get(project.id)!;
    const tasks: SearchTaskDTO[] = [];
    for (const candidate of entry.top) {
      const row = rowById.get(candidate.id);
      if (!row) continue;
      const list = listById.get(row.homeListId);
      tasks.push({
        ...row,
        projectId: projMeta.id,
        projectName: projMeta.name,
        projectColor: projMeta.color,
        projectIcon: projMeta.icon,
        listName: list?.name ?? "",
        listIcon: list?.icon ?? null,
      });
    }
    if (tasks.length === 0) continue;
    groups.push({
      project: {
        id: projMeta.id,
        name: projMeta.name,
        color: projMeta.color,
        icon: projMeta.icon,
      },
      totalCount: entry.total,
      hasMore: entry.total > tasks.length,
      tasks,
    });
  }

  return {
    query,
    includeCompleted,
    totalMatches: visibleCandidates.length,
    totalCompletedMatches,
    projects: projectCounts,
    groups,
    statusesByProject,
  };
}

/**
 * Dedicated project-scoped title search (`/s/[spaceId]/p/[projectId]/search`).
 * Always sorted by relevance; returns per-list match counts, open/completed match totals,
 * and native project statuses for Status/List/None grouping.
 */
export async function searchProjectTasks(
  ctx: Ctx,
  input: SearchProjectTasksInput,
): Promise<ProjectSearchResultDTO> {
  const header = await getProjectSearchHeader(ctx, { projectId: input.projectId });
  const query = input.query.trim();
  const includeCompleted = input.includeCompleted ?? false;
  const tokens = tokenizeSearchQuery(query);

  if (tokens.length === 0) {
    return {
      query,
      includeCompleted,
      project: {
        id: header.id,
        spaceId: header.spaceId,
        name: header.name,
        color: header.color,
        icon: header.icon,
      },
      lists: header.lists.map((l) => ({ ...l, matchCount: 0 })),
      statuses: header.statuses,
      totalOpenMatches: 0,
      totalCompletedMatches: 0,
      totalMatches: 0,
      tasks: [],
    };
  }

  const candidates = await db.task.findMany({
    where: {
      projectId: header.id,
      deletedAt: null,
      homeList: { archivedAt: null },
      ...titleWhere(tokens),
    },
    select: {
      id: true,
      title: true,
      projectId: true,
      homeListId: true,
      completedAt: true,
      updatedAt: true,
    },
    orderBy: { updatedAt: "desc" },
    take: CANDIDATE_SCAN_CAP,
  });

  const scopedForTotals = input.listId
    ? candidates.filter((c) => c.homeListId === input.listId)
    : candidates;
  const totalOpenMatches = scopedForTotals.filter((c) => c.completedAt === null).length;
  const totalCompletedMatches = scopedForTotals.filter((c) => c.completedAt !== null).length;

  const visibleAcrossLists = includeCompleted
    ? candidates
    : candidates.filter((c) => c.completedAt === null);

  const countByList = new Map<string, number>();
  for (const c of visibleAcrossLists) {
    countByList.set(c.homeListId, (countByList.get(c.homeListId) ?? 0) + 1);
  }

  const lists: ProjectSearchListCountDTO[] = header.lists.map((l) => ({
    ...l,
    matchCount: countByList.get(l.id) ?? 0,
  }));

  const filtered = input.listId
    ? visibleAcrossLists.filter((c) => c.homeListId === input.listId)
    : visibleAcrossLists;

  const ranked = rankCandidates(filtered, query).slice(0, PROJECT_RESULTS_CAP);
  if (ranked.length === 0) {
    return {
      query,
      includeCompleted,
      project: {
        id: header.id,
        spaceId: header.spaceId,
        name: header.name,
        color: header.color,
        icon: header.icon,
      },
      lists,
      statuses: header.statuses,
      totalOpenMatches,
      totalCompletedMatches,
      totalMatches: 0,
      tasks: [],
    };
  }

  const { rows } = await loadTaskRows(db, { id: { in: ranked.map((r) => r.id) } });
  const rowById = new Map(rows.map((r) => [r.id, r]));
  const listById = new Map(header.lists.map((l) => [l.id, l]));

  const tasks: SearchTaskDTO[] = [];
  for (const candidate of ranked) {
    const row = rowById.get(candidate.id);
    if (!row) continue;
    const list = listById.get(row.homeListId);
    tasks.push({
      ...row,
      projectId: header.id,
      projectName: header.name,
      projectColor: header.color,
      projectIcon: header.icon,
      listName: list?.name ?? "",
      listIcon: list?.icon ?? null,
    });
  }

  return {
    query,
    includeCompleted,
    project: {
      id: header.id,
      spaceId: header.spaceId,
      name: header.name,
      color: header.color,
      icon: header.icon,
    },
    lists,
    statuses: header.statuses,
    totalOpenMatches,
    totalCompletedMatches,
    totalMatches: filtered.length,
    tasks,
  };
}
