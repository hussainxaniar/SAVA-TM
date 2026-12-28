"use server";

import { getCompletedView } from "../services/completed";
import { action } from "./action";
import { completedViewSchema } from "./completed.schema";

/** Read action for TanStack Query refetch on the Completed view. */
export const getCompletedViewAction = action(completedViewSchema, (input, ctx) =>
  getCompletedView(ctx, input),
);
