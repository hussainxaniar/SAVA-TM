import { db } from "../db";
import { AppError } from "../errors";
import { requireMember } from "../guards";
import { toStatusDTO } from "./statuses";
import { loadTaskRows } from "./task-rows";
import type { Ctx, StatusDTO, TaskRowDTO, UserLite } from "./types";

/*
 * Completed view service: returns live completed tasks within a time window [from, to],
 * previous-period samples for delta comparison, optional wider pace samples (e.g. 7-day pace
 * on the Today preset), and active space projects + members for filtering and the leaderboard.
 */

const MAX_SPAN_MS = 366 * 24 * 60 * 60 * 1000;

export type CompletedTaskDTO = TaskRowDTO & {
  projectId: string;
  projectName: string;
  projectColor: string;
  projectIcon: string | null;
  listName: string;
};

export type CompletedProjectSummaryDTO = {
  id: string;
  name: string;
  color: string;
  icon: string | null;
};

export type CompletedPaceSampleDTO = {
  completedAt: string;
  projectId: string;
  assigneeIds: string[];
};

export type CompletedPrevSampleDTO = {
  projectId: string;
  assigneeIds: string[];
};

export type CompletedViewDTO = {
  tasks: CompletedTaskDTO[];
  /** Samples covering [paceFrom, paceTo] when wider than [from, to]; else mirrors `tasks`. */
  paceSamples: CompletedPaceSampleDTO[];
  /** Lightweight samples for the comparison window [prevFrom, prevTo] so client filters update the delta. */
  previousSamples: CompletedPrevSampleDTO[];
  projects: CompletedProjectSummaryDTO[];
  members: UserLite[];
  statusesByProject: Record<string, StatusDTO[]>;
};

export type GetCompletedViewInput = {
  spaceId: string;
  from: string;
  to: string;
  prevFrom?: string;
  prevTo?: string;
  paceFrom?: string;
  paceTo?: string;
};

function parseBound(value: string, label: string): Date {
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) {
    throw new AppError("VALIDATION", `${label} isn't a valid date`);
  }
  return d;
}

function assertRange(from: Date, to: Date, label: string) {
  if (from.getTime() > to.getTime()) {
    throw new AppError("VALIDATION", `${label} start must be before end`);
  }
  if (to.getTime() - from.getTime() > MAX_SPAN_MS) {
    throw new AppError("VALIDATION", `${label} cannot exceed 366 days`);
  }
}

/**
 * Completed tasks for a space within [from, to], newest completed first. Excludes soft-deleted
 * tasks and tasks inside archived projects or archived lists (matching getMyTasks).
 */
export async function getCompletedView(
  ctx: Ctx,
  input: GetCompletedViewInput,
): Promise<CompletedViewDTO> {
  await requireMember(ctx.userId, input.spaceId);

  const from = parseBound(input.from, "Start date");
  const to = parseBound(input.to, "End date");
  assertRange(from, to, "Date range");

  const prevFrom = input.prevFrom ? parseBound(input.prevFrom, "Previous start date") : null;
  const prevTo = input.prevTo ? parseBound(input.prevTo, "Previous end date") : null;
  if (prevFrom && prevTo) assertRange(prevFrom, prevTo, "Previous range");

  const paceFrom = input.paceFrom ? parseBound(input.paceFrom, "Pace start date") : null;
  const paceTo = input.paceTo ? parseBound(input.paceTo, "Pace end date") : null;
  if (paceFrom && paceTo) assertRange(paceFrom, paceTo, "Pace range");

  const needsSeparatePace =
    paceFrom !== null &&
    paceTo !== null &&
    (paceFrom.getTime() < from.getTime() || paceTo.getTime() > to.getTime());

  const liveScope = {
    spaceId: input.spaceId,
    deletedAt: null,
    project: { archivedAt: null },
    homeList: { archivedAt: null },
  };

  const [{ rows, records }, projects, members, prevRows, paceRows] = await Promise.all([
    loadTaskRows(db, {
      ...liveScope,
      completedAt: { gte: from, lte: to },
    }),
    db.project.findMany({
      where: { spaceId: input.spaceId, archivedAt: null },
      orderBy: { position: "asc" },
      select: {
        id: true,
        name: true,
        color: true,
        icon: true,
        statuses: { orderBy: { position: "asc" } },
      },
    }),
    db.spaceMember.findMany({
      where: { spaceId: input.spaceId },
      orderBy: { joinedAt: "asc" },
      select: { user: { select: { id: true, name: true, image: true } } },
    }),
    prevFrom && prevTo
      ? db.task.findMany({
          where: {
            ...liveScope,
            completedAt: { gte: prevFrom, lte: prevTo },
          },
          select: {
            projectId: true,
            assignees: { select: { userId: true } },
          },
        })
      : Promise.resolve([]),
    needsSeparatePace && paceFrom && paceTo
      ? db.task.findMany({
          where: {
            ...liveScope,
            completedAt: { gte: paceFrom, lte: paceTo },
          },
          select: {
            completedAt: true,
            projectId: true,
            assignees: { select: { userId: true } },
          },
        })
      : Promise.resolve(null),
  ]);

  const listIds = [...new Set(records.map((r) => r.homeListId))];
  const lists =
    listIds.length > 0
      ? await db.list.findMany({
          where: { id: { in: listIds } },
          select: { id: true, name: true },
        })
      : [];

  const projectById = new Map(projects.map((p) => [p.id, p]));
  const listById = new Map(lists.map((l) => [l.id, l.name]));
  const projectOf = new Map(records.map((r) => [r.id, r.projectId]));

  const tasks: CompletedTaskDTO[] = rows
    .map((row) => {
      const project = projectById.get(projectOf.get(row.id)!)!;
      return {
        ...row,
        projectId: project.id,
        projectName: project.name,
        projectColor: project.color,
        projectIcon: project.icon,
        listName: listById.get(row.homeListId) ?? "",
      };
    })
    .sort((a, b) => {
      const ta = a.completedAt ? new Date(a.completedAt).getTime() : 0;
      const tb = b.completedAt ? new Date(b.completedAt).getTime() : 0;
      return tb - ta || a.title.localeCompare(b.title);
    });

  const paceSamples: CompletedPaceSampleDTO[] = paceRows
    ? paceRows
        .filter((r): r is typeof r & { completedAt: Date } => r.completedAt !== null)
        .map((r) => ({
          completedAt: r.completedAt.toISOString(),
          projectId: r.projectId,
          assigneeIds: r.assignees.map((a) => a.userId),
        }))
    : tasks
        .filter((t): t is CompletedTaskDTO & { completedAt: string } => t.completedAt !== null)
        .map((t) => ({
          completedAt: t.completedAt,
          projectId: t.projectId,
          assigneeIds: t.assignees.map((a) => a.id),
        }));

  const previousSamples: CompletedPrevSampleDTO[] = prevRows.map((r) => ({
    projectId: r.projectId,
    assigneeIds: r.assignees.map((a) => a.userId),
  }));

  return {
    tasks,
    paceSamples,
    previousSamples,
    projects: projects.map(({ id, name, color, icon }) => ({ id, name, color, icon })),
    members: members.map((m) => m.user),
    statusesByProject: Object.fromEntries(projects.map((p) => [p.id, p.statuses.map(toStatusDTO)])),
  };
}
