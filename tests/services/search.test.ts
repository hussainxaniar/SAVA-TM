import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/server/db";
import { createList } from "@/server/services/lists";
import { createProject } from "@/server/services/projects";
import { searchProjectTasks, searchSpaceTasks } from "@/server/services/search";
import { createTask, deleteTask } from "@/server/services/tasks";
import { makeSpace, makeUser, resetDb } from "../helpers/db";

beforeAll(resetDb);

const as = (userId: string) => ({ userId });
let s: Awaited<ReturnType<typeof makeSpace<"owner" | "member">>>;
let owner: { userId: string };
let erpProjectId: string;
let erpFeaturesId: string;
let erpBugsId: string;
let erpDoneId: string;
let tmProjectId: string;
let tmFeaturesId: string;

beforeEach(async () => {
  s = await makeSpace({ owner: "OWNER", member: "MEMBER" });
  owner = as(s.users.owner.id);

  ({ projectId: erpProjectId, firstListId: erpFeaturesId } = await createProject(owner, {
    spaceId: s.space.id,
    name: "Sava ERP",
  }));
  erpBugsId = (await createList(owner, { projectId: erpProjectId, name: "Tests & Bugs" })).listId;
  erpDoneId = (
    await db.status.findFirstOrThrow({ where: { projectId: erpProjectId, category: "DONE" } })
  ).id;

  ({ projectId: tmProjectId, firstListId: tmFeaturesId } = await createProject(owner, {
    spaceId: s.space.id,
    name: "SAVA TM",
  }));
});

describe("searchSpaceTasks", () => {
  it("matches titles case-insensitively, excludes completed by default, and caps each project to 10 with hasMore", async () => {
    // 12 open matches in Sava ERP + 1 completed match + 1 deleted match
    for (let i = 1; i <= 12; i++) {
      await createTask(owner, {
        listId: i <= 9 ? erpFeaturesId : erpBugsId,
        title: `Sale return scenario ${i}`,
      });
    }
    await createTask(owner, {
      listId: erpFeaturesId,
      title: "Completed return task",
      statusId: erpDoneId,
    });
    const deleted = await createTask(owner, {
      listId: erpFeaturesId,
      title: "Deleted return task",
    });
    await deleteTask(owner, { taskId: deleted.id });

    // 1 open match in SAVA TM
    await createTask(owner, {
      listId: tmFeaturesId,
      title: "Return focus on Esc",
    });

    const openOnly = await searchSpaceTasks(owner, {
      spaceId: s.space.id,
      query: "RETURN",
    });

    expect(openOnly.includeCompleted).toBe(false);
    expect(openOnly.totalMatches).toBe(13);
    expect(openOnly.totalCompletedMatches).toBe(1);
    expect(openOnly.projects.map((p) => [p.name, p.matchCount])).toEqual([
      ["Sava ERP", 12],
      ["SAVA TM", 1],
    ]);

    expect(openOnly.groups).toHaveLength(2);
    expect(openOnly.groups[0]).toMatchObject({
      project: { id: erpProjectId, name: "Sava ERP" },
      totalCount: 12,
      hasMore: true,
    });
    expect(openOnly.groups[0].tasks).toHaveLength(10);
    expect(openOnly.groups[1]).toMatchObject({
      project: { id: tmProjectId, name: "SAVA TM" },
      totalCount: 1,
      hasMore: false,
    });

    // Filtering to one project keeps project chip counts across the space intact
    const filtered = await searchSpaceTasks(owner, {
      spaceId: s.space.id,
      query: "return",
      projectId: tmProjectId,
    });
    expect(filtered.groups.map((g) => g.project.id)).toEqual([tmProjectId]);
    expect(filtered.projects.find((p) => p.id === erpProjectId)?.matchCount).toBe(12);

    // Opting into completed tasks includes the DONE row
    const withDone = await searchSpaceTasks(owner, {
      spaceId: s.space.id,
      query: "return",
      includeCompleted: true,
    });
    expect(withDone.totalMatches).toBe(14);
    expect(withDone.groups[0].totalCount).toBe(13);
  });

  it("treats %, _ and backslash as plain characters", async () => {
    for (const title of ["Rename user_id", "Ship 100% of it", "Path C:\\temp", "Plain title"]) {
      await createTask(owner, { listId: erpFeaturesId, title });
    }
    const titles = async (query: string) =>
      (await searchSpaceTasks(owner, { spaceId: s.space.id, query })).groups.flatMap((g) =>
        g.tasks.map((t) => t.title),
      );

    expect(await titles("_")).toEqual(["Rename user_id"]);
    expect(await titles("%")).toEqual(["Ship 100% of it"]);
    expect(await titles("\\")).toEqual(["Path C:\\temp"]);
  });

  it("supports multi-word AND matching and refuses non-members", async () => {
    await createTask(owner, { listId: erpFeaturesId, title: "Fix sales return VAT" });
    await createTask(owner, { listId: erpFeaturesId, title: "Fix purchase invoice" });

    const res = await searchSpaceTasks(owner, {
      spaceId: s.space.id,
      query: "vat return",
    });
    expect(res.groups.flatMap((g) => g.tasks.map((t) => t.title))).toEqual([
      "Fix sales return VAT",
    ]);

    const outsider = await makeUser("Outsider");
    await expect(
      searchSpaceTasks(as(outsider.id), { spaceId: s.space.id, query: "return" }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});

describe("searchProjectTasks", () => {
  it("returns at most 250 rows and reports how many matched", async () => {
    const first = await createTask(owner, { listId: erpFeaturesId, title: "Bulk item 0" });
    const row = await db.task.findUniqueOrThrow({ where: { id: first.id } });
    await db.task.createMany({
      data: Array.from({ length: 254 }, (_, i) => ({
        spaceId: row.spaceId,
        projectId: row.projectId,
        homeListId: row.homeListId,
        statusId: row.statusId,
        createdById: row.createdById,
        position: row.position,
        title: `Bulk item ${i + 1}`,
      })),
    });

    const res = await searchProjectTasks(owner, { projectId: erpProjectId, query: "bulk" });
    expect(res.tasks).toHaveLength(250);
    expect(res.totalMatches).toBe(255);
  });

  it("returns all relevance-sorted matches in a project, per-list counts, and open/completed totals", async () => {
    await createTask(owner, { listId: erpFeaturesId, title: "Return" });
    await createTask(owner, { listId: erpFeaturesId, title: "Sales return follow-ups" });
    await createTask(owner, { listId: erpBugsId, title: "Fix return rounding bug" });
    await createTask(owner, {
      listId: erpBugsId,
      title: "Done return check",
      statusId: erpDoneId,
    });
    await createTask(owner, { listId: tmFeaturesId, title: "Return in another project" });

    const open = await searchProjectTasks(owner, {
      projectId: erpProjectId,
      query: "return",
    });

    expect(open.totalOpenMatches).toBe(3);
    expect(open.totalMatches).toBe(3);
    expect(open.totalCompletedMatches).toBe(1);
    expect(open.tasks.map((t) => t.title)[0]).toBe("Return"); // exact match ranks first
    expect(open.lists.map((l) => [l.name, l.matchCount])).toEqual([
      ["General", 2],
      ["Tests & Bugs", 1],
    ]);

    // Filter by list + include completed
    const bugsWithDone = await searchProjectTasks(owner, {
      projectId: erpProjectId,
      query: "return",
      listId: erpBugsId,
      includeCompleted: true,
    });
    expect(bugsWithDone.tasks.map((t) => t.title).sort()).toEqual([
      "Done return check",
      "Fix return rounding bug",
    ]);
    expect(bugsWithDone.totalOpenMatches).toBe(1);
    expect(bugsWithDone.totalCompletedMatches).toBe(1);
  });
});
