import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/server/db";
import { getCompletedView } from "@/server/services/completed";
import { createProject } from "@/server/services/projects";
import { createTask, deleteTask, setCompleted, undoReopen, updateTask } from "@/server/services/tasks";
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
      { projectId, creditedIds: [s.users.member.id] },
    ]);
    expect(data.projects.map((p) => p.name)).toEqual(["Core"]);
    expect(data.members).toHaveLength(2);
  });

  it("credits assignees, else the nearest assigned ancestor, else whoever completed the task", async () => {
    const { owner: o, member: m } = s.users;
    const member = as(m.id);
    const add = (title: string, over: { parentId?: string; assigneeIds?: string[] } = {}) =>
      createTask(owner, { listId, title, ...over });

    const parent = await add("Parent", { assigneeIds: [m.id] });
    const child = await add("Child", { parentId: parent.id });
    const grandchild = await add("Grandchild", { parentId: child.id });
    const ownAssignee = await add("Own assignee", { parentId: parent.id, assigneeIds: [o.id] });
    const byAction = await add("Completed by member");
    const byStatus = await add("Status set by member");
    const undone = await add("Reopened and undone by owner");
    const unknown = await add("No record");

    for (const t of [grandchild, child, ownAssignee, parent]) await setCompleted(owner, { taskId: t.id, completed: true });
    await setCompleted(member, { taskId: byAction.id, completed: true });
    await updateTask(member, { taskId: byStatus.id, statusId: doneStatusId });

    // Finished by member an hour ago; the owner's Reopen + Undo must not take the credit.
    await setCompleted(member, { taskId: undone.id, completed: true });
    const hourAgo = new Date(Date.now() - 60 * 60 * 1000);
    await db.task.update({ where: { id: undone.id }, data: { completedAt: hourAgo } });
    await db.activity.updateMany({ where: { taskId: undone.id, type: "TASK_COMPLETED" }, data: { createdAt: hourAgo } });
    await setCompleted(owner, { taskId: undone.id, completed: false });
    await undoReopen(owner, { taskId: undone.id });

    await db.task.update({ where: { id: unknown.id }, data: { statusId: doneStatusId, completedAt: new Date() } });

    const from = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    const to = new Date(Date.now() + 60 * 1000).toISOString();
    const data = await getCompletedView(owner, { spaceId: s.space.id, from, to, prevFrom: from, prevTo: to });
    const expected = {
      Parent: [m.id],
      Child: [m.id],
      Grandchild: [m.id],
      "Own assignee": [o.id],
      "Completed by member": [m.id],
      "Status set by member": [m.id],
      "Reopened and undone by owner": [m.id],
      "No record": [],
    };
    expect(Object.fromEntries(data.tasks.map((t) => [t.title, t.creditedTo.map((u) => u.id)]))).toEqual(expected);
    const ids = (samples: { creditedIds: string[] }[]) => samples.map((x) => x.creditedIds.join()).sort();
    expect(ids(data.previousSamples)).toEqual(Object.values(expected).map((x) => x.join()).sort());
    expect(ids(data.paceSamples)).toEqual(ids(data.previousSamples));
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
