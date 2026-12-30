import { Suspense } from "react";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { QuickAddDialog } from "@/components/quick-add/quick-add-dialog";
import { GlobalSearchDialog } from "@/components/search/global-search-dialog";
import { GlobalShortcuts } from "@/components/shortcuts/global-shortcuts";
import { Sidebar } from "@/components/sidebar/sidebar";
import { TaskDialogHost } from "@/components/task-dialog/task-dialog-host";
import { MobileHintProvider } from "@/hooks/mobile-hint";
import { SpaceMembersProvider } from "@/hooks/use-space-members";
import { isPhoneRequest } from "@/lib/mobile-hint";
import { can } from "@/server/guards";
import { getSessionUser } from "@/server/auth";
import { getSidebar } from "@/server/services/projects";
import { listMembers, listMySpaces } from "@/server/services/spaces";

// Space shell: sidebar (Section 9.1) + main view. Lives here rather than in (app)/layout
// because the sidebar is space-scoped and only this segment knows `spaceId`.
export default async function SpaceLayout({
  params,
  children,
}: {
  params: Promise<{ spaceId: string }>;
  children: React.ReactNode;
}) {
  const { spaceId } = await params;
  const user = await getSessionUser();
  const ctx = { userId: user.id };
  const spaces = await listMySpaces(ctx);
  const current = spaces.find((s) => s.id === spaceId);
  if (!current) notFound(); // not a member, or no such space — indistinguishable (7.4)
  const [{ projects }, members] = await Promise.all([getSidebar(ctx, { spaceId }), listMembers(ctx, { spaceId })]);
  // Quick add's @ autocomplete and the task dialog's assignee picker (current members only, 6.8).
  const memberList = members.map(({ id, name, image }) => ({ id, name, image }));

  const phone = isPhoneRequest(await headers());

  return (
    <MobileHintProvider mobile={phone}>
    <SpaceMembersProvider members={memberList}>
      {/* The shell (sidebar / mobile top bar + drawer / main area) renders the view; 9.1. */}
      <Sidebar
        space={current}
        spaces={spaces}
        projects={projects}
        user={{ id: user.id, name: user.name, email: user.email, image: user.image }}
        canArchiveProjects={can(current.role, "archiveProject")}
      >
        {children}
      </Sidebar>
      {/* Reads ?task= (useSearchParams), so it sits in its own Suspense boundary. */}
      <Suspense fallback={null}>
        <TaskDialogHost
          spaceId={spaceId}
          members={memberList}
          me={{ id: user.id, name: user.name, image: user.image }}
        />
      </Suspense>
      <QuickAddDialog spaceId={spaceId} projects={projects} members={memberList} />
      {/* Reads searchParams to preserve existing query params when opening a task from search. */}
      <Suspense fallback={null}>
        <GlobalSearchDialog spaceId={spaceId} projects={projects} />
      </Suspense>
      {/* Global shortcuts (9.7) and the "Keyboard shortcuts" help dialog. */}
      <GlobalShortcuts spaceId={spaceId} />
    </SpaceMembersProvider>
    </MobileHintProvider>
  );
}
