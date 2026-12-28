import { z } from "zod";

const id = z.string().min(1);
const isoDate = z.string().min(1);

export const completedViewSchema = z.object({
  spaceId: id,
  from: isoDate,
  to: isoDate,
  prevFrom: isoDate.optional(),
  prevTo: isoDate.optional(),
  paceFrom: isoDate.optional(),
  paceTo: isoDate.optional(),
});
