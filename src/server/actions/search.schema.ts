import { z } from "zod";
import { MAX_SEARCH_QUERY_LEN } from "@/lib/search";

const id = z.string().min(1);
const query = z.string().max(MAX_SEARCH_QUERY_LEN);

export const searchSpaceTasksSchema = z.object({
  spaceId: id,
  query,
  projectId: id.nullable().optional(),
  includeCompleted: z.boolean().optional(),
  perProjectLimit: z.number().int().min(1).max(50).optional(),
});

export const searchProjectTasksSchema = z.object({
  projectId: id,
  query,
  listId: id.nullable().optional(),
  includeCompleted: z.boolean().optional(),
});
