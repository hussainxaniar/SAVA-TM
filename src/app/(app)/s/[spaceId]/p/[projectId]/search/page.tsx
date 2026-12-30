import { notFound } from "next/navigation";
import { ProjectSearchView } from "@/components/search/project-search-view";
import { getSessionUser } from "@/server/auth";
import { AppError } from "@/server/errors";
import { getProjectSearchHeader } from "@/server/services/search";

// Dedicated project-specific task search page (`/s/[spaceId]/p/[projectId]/search?q=...`).
// Landed on from the global ⌘K modal's "Show all N results in <Project>" row or directly via URL.
export default async function ProjectSearchPage({
  params,
  searchParams,
}: {
  params: Promise<{ spaceId: string; projectId: string }>;
  searchParams: Promise<{ q?: string; list?: string; completed?: string }>;
}) {
  const [{ spaceId, projectId }, sp] = await Promise.all([params, searchParams]);
  const user = await getSessionUser();

  const header = await getProjectSearchHeader({ userId: user.id }, { projectId }).catch((e) => {
    if (e instanceof AppError && e.code === "NOT_FOUND") notFound();
    throw e;
  });

  if (header.spaceId !== spaceId) notFound();

  const initialQuery = typeof sp.q === "string" ? sp.q : "";
  const initialListId =
    typeof sp.list === "string" && header.lists.some((l) => l.id === sp.list) ? sp.list : null;
  const initialIncludeCompleted = sp.completed === "1" || sp.completed === "true";

  return (
    <ProjectSearchView
      spaceId={spaceId}
      header={header}
      initialQuery={initialQuery}
      initialListId={initialListId}
      initialIncludeCompleted={initialIncludeCompleted}
    />
  );
}
