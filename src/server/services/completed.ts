import type { Prisma } from "@prisma/client";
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
  /** Who the completion counts for (see loadCredits); may differ from `assignees`. */
  creditedTo: UserLite[];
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
  creditedIds: string[];
};

export type CompletedPrevSampleDTO = {
  projectId: string;
  creditedIds: string[];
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

const CREDIT_WINDOW_MS = 60_000;
const userLite = { select: { id: true, name: true, image: true } };
const assigneeUsers = { orderBy: { assignedAt: "asc" as const }, select: { user: userLite } };

/**
 * Who each completed task counts for: its assignees; else those of the nearest ancestor that has
 * any (people usually assign only the parent); else the person who completed it. There is no
 * "done by" column: that person is the actor of the activity row written together with
 * `completedAt`, so the row closest in time to it (this also holds after an undone Reopen, which
 * puts the original time back). Empty when a completion has no such row, e.g. an Admin turned the
 * task's status into a Done one.
 */
async function loadCredits(where: Prisma.TaskWhereInput): Promise<Map<string, UserLite[]>> {
  const tasks = await db.task.findMany({
    where,
    select: {
      id: true,
      completedAt: true,
      assignees: assigneeUsers,
      parent: { select: { assignees: assigneeUsers, parent: { select: { assignees: assigneeUsers } } } },
    },
  });
  const credits = new Map<string, UserLite[]>();
  const completedAt = new Map<string, number>();
  for (const t of tasks) {
    const nearest = [t.assignees, t.parent?.assignees, t.parent?.parent?.assignees].find((a) => a && a.length > 0);
    credits.set(t.id, nearest?.map((a) => a.user) ?? []);
    if (!nearest && t.completedAt) completedAt.set(t.id, t.completedAt.getTime());
  }
  if (completedAt.size === 0) return credits;

  const events = await db.activity.findMany({
    where: { taskId: { in: [...completedAt.keys()] }, type: { in: ["TASK_COMPLETED", "STATUS_CHANGED"] } },
    select: { taskId: true, createdAt: true, actor: userLite },
  });
  const closest = new Map<string, number>();
  for (const e of events) {
    const gap = Math.abs(e.createdAt.getTime() - completedAt.get(e.taskId)!);
    if (gap > CREDIT_WINDOW_MS || gap >= (closest.get(e.taskId) ?? Infinity)) continue;
    closest.set(e.taskId, gap);
    credits.set(e.taskId, [e.actor]);
  }
  return credits;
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
            id: true,
            projectId: true,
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
            id: true,
            completedAt: true,
            projectId: true,
          },
        })
      : Promise.resolve(null),
  ]);

  // One lookup for all three sets; the ranges can overlap.
  const creditedTo = await loadCredits({
    id: { in: [...new Set([...records, ...prevRows, ...(paceRows ?? [])].map((r) => r.id))] },
  });
  const creditedIds = (taskId: string) => (creditedTo.get(taskId) ?? []).map((u) => u.id);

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
        creditedTo: creditedTo.get(row.id) ?? [],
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
          creditedIds: creditedIds(r.id),
        }))
    : tasks
        .filter((t): t is CompletedTaskDTO & { completedAt: string } => t.completedAt !== null)
        .map((t) => ({
          completedAt: t.completedAt,
          projectId: t.projectId,
          creditedIds: t.creditedTo.map((u) => u.id),
        }));

  const previousSamples: CompletedPrevSampleDTO[] = prevRows.map((r) => ({
    projectId: r.projectId,
    creditedIds: creditedIds(r.id),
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
