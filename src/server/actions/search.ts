"use server";

import { searchProjectTasks, searchSpaceTasks } from "../services/search";
import { action } from "./action";
import { searchProjectTasksSchema, searchSpaceTasksSchema } from "./search.schema";

/** Global ⌘K search across a space (capped per project, open tasks only by default). */
export const searchSpaceTasksAction = action(searchSpaceTasksSchema, (input, ctx) =>
  searchSpaceTasks(ctx, input),
);

/** Dedicated project search page query (relevance-sorted, list counts, open/completed totals). */
export const searchProjectTasksAction = action(searchProjectTasksSchema, (input, ctx) =>
  searchProjectTasks(ctx, input),
);
