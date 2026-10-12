"use client";

import Link from "next/link";
import { DocTitle } from "@/components/docs/doc-title";
import { PageEditor } from "@/components/docs/page-editor";
import { PageTree } from "@/components/docs/page-tree";
import { MobileDocView } from "@/components/mobile/doc-view";
import { ProjectIcon } from "@/components/project-icon";
import { useIsMobile } from "@/hooks/use-media-query";
import { usePageTree } from "@/hooks/use-doc";
import type { DocViewDTO, UserLite } from "@/server/services/types";

export type DocViewProps = {
  initialData: DocViewDTO;
  me: UserLite;
};

/**
 * Section 11.1 doc view: the header band (project breadcrumb line, then the 28px doc title),
 * the 220px page tree on the left and the editor filling the rest. First paint is
 * server-rendered; the tree hydrates into ['doc', docId, 'tree']. On a phone the whole view
 * is the mobile screen (M-07): a navigation bar, the title block and the editor, with the page
 * tree in a bottom sheet.
 */
export function DocView(props: DocViewProps) {
  const { initialData, me } = props;
  const { doc, page } = initialData;
  const { data: tree } = usePageTree(doc.id, initialData.tree);
  const isMobile = useIsMobile();

  if (isMobile) {
    return <MobileDocView initialData={initialData} me={me} tree={tree} />;
  }

  return (
    <div className="flex h-full flex-col">
      <header className="w-full shrink-0 border-b border-border bg-sidebar/50 pb-4">
        <div className="mx-auto w-full max-w-[880px] px-4 pt-5 md:px-6">
          <div className="flex h-5 items-center gap-1.5">
            <ProjectIcon icon={doc.projectIcon} color={doc.projectColor} className="size-3.5" />
            <Link
              href={`/s/${doc.spaceId}/p/${doc.projectId}`}
              className="text-[13px] text-muted-foreground hover:underline"
            >
              {doc.projectName}
            </Link>
          </div>
          <div className="mt-2 flex h-11 items-center">
            <DocTitle docId={doc.id} title={doc.title} />
          </div>
        </div>
      </header>
      <div className="flex min-h-0 flex-1 flex-col md:flex-row">
        <PageTree
          docId={doc.id}
          spaceId={doc.spaceId}
          projectId={doc.projectId}
          tree={tree}
          currentPageId={page.id}
        />
        <div className="min-w-0 flex-1 overflow-y-auto">
          <PageEditor key={page.id} docId={doc.id} spaceId={doc.spaceId} page={page} me={me} />
        </div>
      </div>
    </div>
  );
}