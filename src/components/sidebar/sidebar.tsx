"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  IconCalendar,
  IconChecks,
  IconCircleCheck,
  IconLayoutSidebar,
  IconPlus,
  IconSearch,
} from "@tabler/icons-react";
import { cn } from "@/lib/utils";
import { requestQuickAdd } from "@/lib/quick-add";
import { requestGlobalSearch } from "@/lib/search";
import { useSearchShortcutLabel } from "@/hooks/use-search-shortcut-label";
import { NotificationBell } from "@/components/notifications/notification-bell";
import { ThemeToggle } from "@/components/theme-toggle";
import { TOGGLE_SIDEBAR_EVENT } from "@/hooks/use-global-shortcuts";
import { useLocalStorage } from "@/hooks/use-local-storage";
import { useIsMobile } from "@/hooks/use-media-query";
import { MobileShell } from "@/components/mobile/mobile-shell";
import type { SidebarDTO, SpaceSummaryDTO } from "@/server/services/types";
import { SpaceSwitcher } from "./space-switcher";
import { ProjectTree } from "./project-tree";
import { NewProjectDialog } from "./new-project-dialog";
import { UserMenu } from "./user-menu";

export type SidebarProps = {
  space: SpaceSummaryDTO;
  spaces: SpaceSummaryDTO[];
  projects: SidebarDTO["projects"];
  user: { id: string; name: string; email: string; image: string | null };
  canArchiveProjects: boolean;
  /** The main view; rendered by the shell so collapse/drawer state can live here (9.1). */
  children: React.ReactNode;
};

const navRow =
  "flex h-8 items-center gap-2.5 rounded-md px-2 text-sm text-foreground hover:bg-sidebar-accent";
const navRowActive = "bg-selected font-medium text-selected-foreground";

function NavLink({
  href,
  icon: Icon,
  label,
}: {
  href: string;
  icon: React.ComponentType<{ className?: string }>;
  label: string;
}) {
  const pathname = usePathname();
  const active = pathname.startsWith(href);
  return (
    <Link href={href} className={cn(navRow, active && navRowActive)}>
      <Icon
        className={cn(
          "size-[18px] shrink-0 text-muted-foreground",
          active && "text-selected-foreground",
        )}
      />
      {label}
    </Link>
  );
}

/** Switcher, Add task, Search trigger, nav, project tree and the user footer. */
function SidebarContent({
  space,
  spaces,
  projects,
  user,
  canArchiveProjects,
}: Omit<SidebarProps, "children">) {
  const [newProjectOpen, setNewProjectOpen] = useState(false);
  const searchShortcut = useSearchShortcutLabel();

  return (
    <>
      <div className="flex items-center gap-1">
        <div className="min-w-0 grow">
          <SpaceSwitcher current={space} spaces={spaces} />
        </div>
        <NotificationBell spaceId={space.id} />
      </div>
      <button
        type="button"
        onClick={requestQuickAdd}
        className="mt-2 flex h-9 items-center gap-2 rounded-md px-2 hover:bg-sidebar-accent"
      >
        <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-primary">
          <IconPlus className="size-3 text-primary-foreground" strokeWidth={3} />
        </span>
        <span className="grow text-left text-sm font-semibold text-primary">
          Add task
        </span>
        <span className="rounded-[4px] border border-border bg-background px-[5px] text-xs font-medium text-muted-foreground">
          Q
        </span>
      </button>
      <button
        type="button"
        onClick={requestGlobalSearch}
        className="mt-1.5 flex h-8 w-full items-center gap-2 rounded-md border border-input bg-background px-2 text-[13px] text-muted-foreground transition-colors hover:bg-sidebar-accent hover:text-foreground"
      >
        <IconSearch className="size-3.5 shrink-0" stroke={2} aria-hidden />
        <span className="grow truncate text-left">Search tasks…</span>
        <span className="rounded-[4px] border border-border bg-sidebar px-[5px] font-mono text-[11px] font-medium text-muted-foreground">
          {searchShortcut}
        </span>
      </button>
      <nav className="mt-2 flex flex-col">
        <NavLink
          href={`/s/${space.id}/my-tasks`}
          icon={IconCircleCheck}
          label="My Tasks"
        />
        <NavLink
          href={`/s/${space.id}/completed`}
          icon={IconChecks}
          label="Completed"
        />
        <NavLink
          href={`/s/${space.id}/calendar`}
          icon={IconCalendar}
          label="Calendar"
        />
      </nav>
      <div className="mt-5 flex h-7 items-center px-2">
        <p className="grow text-xs font-semibold tracking-[0.02em] text-muted-foreground">
          Projects
        </p>
        <button
          type="button"
          aria-label="New project"
          onClick={() => setNewProjectOpen(true)}
          className="flex size-4 items-center justify-center text-muted-foreground hover:text-foreground"
        >
          <IconPlus className="size-4" />
        </button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <ProjectTree
          spaceId={space.id}
          projects={projects}
          canArchiveProjects={canArchiveProjects}
        />
        <button
          type="button"
          onClick={() => setNewProjectOpen(true)}
          className="mt-1 flex h-8 w-full items-center gap-2 rounded-md px-2 text-sm text-muted-foreground hover:bg-sidebar-accent"
        >
          <IconPlus className="size-4 shrink-0" />
          New project
        </button>
        <NewProjectDialog
          spaceId={space.id}
          projects={projects.map(({ id, name }) => ({ id, name }))}
          open={newProjectOpen}
          onOpenChange={setNewProjectOpen}
        />
      </div>
      <div className="-mx-2 flex h-10 items-center gap-2 border-t border-sidebar-border px-4">
        <UserMenu user={user} spaceId={space.id} />
        <ThemeToggle />
      </div>
    </>
  );
}

/**
 * The space shell (9.1). Above 768px: a 260px sidebar that `[` collapses to 0 (per-browser
 * preference) with a floating reopen button on the main area. Below 768px: the mobile shell
 * (M-01) — a scrolling column over the bottom tab bar, no sidebar at all. `[` and the part-1
 * `sava:toggle-sidebar` event collapse the desktop sidebar.
 */
export function Sidebar({
  space,
  spaces,
  projects,
  user,
  canArchiveProjects,
  children,
}: SidebarProps) {
  const [collapsed, setCollapsed] = useLocalStorage("sava.sidebar.collapsed", false);
  const isMobile = useIsMobile();

  useEffect(() => {
    function onToggle() {
      setCollapsed(!collapsed);
    }
    window.addEventListener(TOGGLE_SIDEBAR_EVENT, onToggle);
    return () => window.removeEventListener(TOGGLE_SIDEBAR_EVENT, onToggle);
  }, [collapsed, setCollapsed]);

  if (isMobile) {
    return <MobileShell spaceId={space.id}>{children}</MobileShell>;
  }

  return (
    <div className="flex h-full flex-col md:flex-row">
      {/* Desktop: the 260px column, collapsed to 0 by `[` with a width transition. */}
      <aside
        className={cn(
          "hidden shrink-0 flex-col overflow-hidden border-r border-sidebar-border bg-sidebar px-2 py-3 transition-[width] duration-200 ease-in-out md:flex",
          collapsed ? "w-0 border-r-0 px-0" : "w-[260px]",
        )}
        // A collapsed sidebar must not stay reachable by Tab.
        inert={collapsed}
      >
        <SidebarContent
          space={space}
          spaces={spaces}
          projects={projects}
          user={user}
          canArchiveProjects={canArchiveProjects}
        />
      </aside>

      {/* Main area; the reopen button floats in its top-left while collapsed. */}
      <div className="relative min-h-0 min-w-0 flex-1 overflow-auto">
        {!isMobile && collapsed && (
          <button
            type="button"
            aria-label="Show sidebar"
            onClick={() => setCollapsed(false)}
            className="absolute left-2 top-2 z-10 flex size-8 items-center justify-center rounded-md border border-border bg-background text-muted-foreground shadow-sm hover:bg-sidebar-accent"
          >
            <IconLayoutSidebar className="size-4" />
          </button>
        )}
        {children}
      </div>
    </div>
  );
}
