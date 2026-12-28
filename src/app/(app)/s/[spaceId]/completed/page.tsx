import { CompletedView } from "@/components/completed/completed-view";
import { getSessionUser } from "@/server/auth";
import { listMySpaces } from "@/server/services/spaces";

// Completed tasks recap view (Weekly + Daily Pace & Leaderboard). Like the calendar, the tasks load
// client-side: "today" and "this week" depend on the browser's time zone, which the server doesn't
// know. The space layout has already refused non-members, and the read action checks again.
export default async function CompletedPage({ params }: { params: Promise<{ spaceId: string }> }) {
  const { spaceId } = await params;
  const user = await getSessionUser();
  const spaces = await listMySpaces({ userId: user.id });
  const spaceName = spaces.find((s) => s.id === spaceId)?.name ?? "Space";
  return <CompletedView spaceId={spaceId} spaceName={spaceName} />;
}
