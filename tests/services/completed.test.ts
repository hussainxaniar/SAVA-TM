import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/server/db";
import { getCompletedView } from "@/server/services/completed";
import { createProject } from "@/server/services/projects";
import { createTask, deleteTask } from "@/server/services/tasks";
import { makeSpace, makeUser, resetDb } from "../helpers/db";

beforeAll(resetDb);

const as = (userId: string) => ({ userId });
let s: Awaited<ReturnType<typeof makeSpace<"owner" | "member">>>;
let owner: { userId: string };
let projectId: string;
let listId: string;
let doneStatusId: string;

beforeEach(async () => {
  s = await makeSpace({ owner: "OWNER", member: "MEMBER" });
  owner = as(s.users.owner.id);
  ({ projectId, firstListId: listId } = await createProject(owner, {
    spaceId: s.space.id,
    name: "Core",
  }));
  const done = await db.status.findFirstOrThrow({ where: { projectId, category: "DONE" } });
  doneStatusId = done.id;
});

describe("getCompletedView", () => {
  it("returns completed tasks in [from, to], excludes open/deleted/archived, and includes previousSamples", async () => {
    const inRange = await createTask(owner, {
      listId,
      title: "Finished this week",
      statusId: doneStatusId,
      assigneeIds: [s.users.owner.id],
    });
    const lastWeek = await createTask(owner, {
      listId,
      title: "Finished last week",
      statusId: doneStatusId,
      assigneeIds: [s.users.member.id],
    });
    await createTask(owner, { listId, title: "Still open", assigneeIds: [s.users.owner.id] });
    const deleted = await createTask(owner, { listId, title: "Deleted done", statusId: doneStatusId });
    await deleteTask(owner, { taskId: deleted.id });

    const archivedProj = await createProject(owner, { spaceId: s.space.id, name: "Archived" });
    const archDone = await db.status.findFirstOrThrow({
      where: { projectId: archivedProj.projectId, category: "DONE" },
    });
    await createTask(owner, {
      listId: archivedProj.firstListId,
      title: "Archived done",
      statusId: archDone.id,
    });
    await db.project.update({
      where: { id: archivedProj.projectId },
      data: { archivedAt: new Date() },
    });

    await db.task.update({
      where: { id: inRange.id },
      data: { completedAt: new Date("2026-12-28T10:00:00.000Z") },
    });
    await db.task.update({
      where: { id: lastWeek.id },
      data: { completedAt: new Date("2026-12-20T10:00:00.000Z") },
    });

    const data = await getCompletedView(owner, {
      spaceId: s.space.id,
      from: "2026-12-22T00:00:00.000Z",
      to: "2026-12-28T23:59:59.999Z",
      prevFrom: "2026-12-15T00:00:00.000Z",
      prevTo: "2026-12-21T23:59:59.999Z",
    });

    expect(data.tasks.map((t) => t.title)).toEqual(["Finished this week"]);
    expect(data.tasks[0]).toMatchObject({
      projectId,
      projectName: "Core",
      listName: "General",
    });
    expect(data.previousSamples).toEqual([
      { projectId, assigneeIds: [s.users.member.id] },
    ]);
    expect(data.projects.map((p) => p.name)).toEqual(["Core"]);
    expect(data.members).toHaveLength(2);
  });

  it("refuses non-members with NOT_FOUND and rejects inverted ranges with VALIDATION", async () => {
    const outsider = await makeUser("Outsider");
    await expect(
      getCompletedView(as(outsider.id), {
        spaceId: s.space.id,
        from: "2026-12-22T00:00:00.000Z",
        to: "2026-12-28T23:59:59.999Z",
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });

    await expect(
      getCompletedView(owner, {
        spaceId: s.space.id,
        from: "2026-12-29T00:00:00.000Z",
        to: "2026-12-22T00:00:00.000Z",
      }),
    ).rejects.toMatchObject({ code: "VALIDATION" });
  });
});
