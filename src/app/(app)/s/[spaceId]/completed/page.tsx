import { notFound } from "next/navigation";
import { CompletedView } from "@/components/completed/completed-view";
import { resolveCompletedRange } from "@/lib/completed";
import { getSessionUser } from "@/server/auth";
import { AppError } from "@/server/errors";
import { getCompletedView } from "@/server/services/completed";
import { listMySpaces } from "@/server/services/spaces";

// Completed tasks recap view (Weekly + Daily Pace & Leaderboard). First paint is server-rendered
// for the current Monday–Sunday week; CompletedView hydrates into TanStack Query for live polling,
// period switching and optimistic Reopen.
export default async function CompletedPage({
  params,
}: {
  params: Promise<{ spaceId: string }>;
}) {
  const { spaceId } = await params;
  const user = await getSessionUser();
  const ctx = { userId: user.id };
  const now = new Date();
  const range = resolveCompletedRange("week", now, { now });

  const initialQuery = {
    spaceId,
    from: range.from.toISOString(),
    to: range.to.toISOString(),
    prevFrom: range.prevFrom.toISOString(),
    prevTo: range.prevTo.toISOString(),
    paceFrom: range.paceFrom.toISOString(),
    paceTo: range.paceTo.toISOString(),
  };

  const [data, spaces] = await Promise.all([
    getCompletedView(ctx, initialQuery).catch((e) => {
      if (e instanceof AppError && e.code === "NOT_FOUND") notFound();
      throw e;
    }),
    listMySpaces(ctx),
  ]);

  const spaceName = spaces.find((s) => s.id === spaceId)?.name ?? "Space";

  return (
    <CompletedView
      spaceId={spaceId}
      spaceName={spaceName}
      initialData={data}
      initialQuery={initialQuery}
      initialAnchorISO={now.toISOString()}
    />
  );
}
