"use client";

import { useState } from "react";
import { format, formatDistanceToNow } from "date-fns";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { revokeOAuthGrantAction } from "@/server/actions/oauth";
import type { OAuthGrantDTO } from "@/server/services/types";

// Section 19: connected apps, listed under AI access on the Integrations page.

const scopeLabels: Record<OAuthGrantDTO["scope"], string> = {
  READ: "Read-only",
  WRITE: "Read and write",
};

function GrantRow({ grant }: { grant: OAuthGrantDTO }) {
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [pending, setPending] = useState(false);

  async function onRevoke() {
    setPending(true);
    // The action refreshes the page itself; the row disappears with the reload.
    const res = await revokeOAuthGrantAction({ grantId: grant.id });
    setPending(false);
    setConfirmOpen(false);
    if (!res.ok) toast.error(res.error.message);
  }

  return (
    <div className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:gap-3">
      <div className="flex min-w-0 shrink-0 flex-wrap items-center gap-2">
        <span className="truncate text-sm font-medium">{grant.appName}</span>
        <Badge variant="secondary">{scopeLabels[grant.scope]}</Badge>
        {!grant.mine && <span className="text-xs text-muted-foreground">{grant.owner.name}</span>}
      </div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground sm:ml-auto sm:justify-end">
        <span className="whitespace-nowrap">{grant.appHost}</span>
        <span className="whitespace-nowrap">
          {grant.lastUsedAt
            ? `Last used ${formatDistanceToNow(new Date(grant.lastUsedAt), { addSuffix: true })}`
            : "Never used"}
        </span>
        <span className="whitespace-nowrap">Connected {format(new Date(grant.createdAt), "MMM d, yyyy")}</span>
        <Button
          variant="outline"
          size="sm"
          className="w-full sm:w-auto"
          disabled={pending}
          onClick={() => setConfirmOpen(true)}
        >
          Revoke
        </Button>
      </div>
      <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Disconnect {grant.appName}?</AlertDialogTitle>
            <AlertDialogDescription>The app loses access immediately.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={(e) => {
                e.preventDefault();
                void onRevoke();
              }}
            >
              Disconnect
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

/** The chat apps connected by signing in (Section 19). Nothing when there are none. */
export function ConnectedApps({ grants }: { grants: OAuthGrantDTO[] }) {
  if (grants.length === 0) return null;
  return (
    <div className="space-y-2">
      <h3 className="text-sm font-medium">Connected apps</h3>
      <div className="divide-y rounded-lg border">
        {grants.map((grant) => (
          <GrantRow key={grant.id} grant={grant} />
        ))}
      </div>
    </div>
  );
}
