"use client";

import { useState } from "react";
import { approveAuthorizationAction, denyAuthorizationAction } from "@/server/actions/oauth";
import type { AuthorizationParams } from "@/server/services/oauth";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";

// Section 19.4: the consent card on /oauth/authorize. Allow or cancel, the browser leaves for
// the app's redirect address either way.

function ScopeOption({
  label,
  selected,
  onSelect,
}: {
  label: string;
  selected: boolean;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      onClick={onSelect}
      className={cn(
        "flex items-center gap-2.5 rounded-md border px-3 py-2 text-sm transition-colors",
        selected ? "border-foreground/30 bg-pill" : "border-input",
      )}
    >
      <span
        className={cn(
          "flex size-4 shrink-0 items-center justify-center rounded-full border",
          selected ? "border-primary" : "border-muted-foreground/50",
        )}
      >
        {selected && <span className="size-2 rounded-full bg-primary" />}
      </span>
      {label}
    </button>
  );
}

export function ConsentCard({
  params,
  appName,
  appHost,
  problem,
  spaces,
  signedInAs,
}: {
  params: AuthorizationParams;
  appName: string | null;
  appHost: string | null;
  problem: string | null;
  spaces: { id: string; name: string }[];
  signedInAs: string;
}) {
  const [spaceId, setSpaceId] = useState(spaces[0]?.id ?? "");
  const [scope, setScope] = useState<"READ" | "WRITE">("WRITE");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const broken = problem !== null || appName === null;
  const noSpace = spaces.length === 0;

  async function onAllow() {
    setPending(true);
    setError(null);
    const res = await approveAuthorizationAction({ params, spaceId, scope });
    if (res.ok) {
      // The page is leaving; keep the buttons disabled so nothing can be sent twice.
      window.location.assign(res.data.url);
      return;
    }
    setPending(false);
    setError(res.error.message);
  }

  async function onCancel() {
    setPending(true);
    setError(null);
    const res = await denyAuthorizationAction({ params });
    if (res.ok) {
      window.location.assign(res.data.url);
      return;
    }
    setPending(false);
    setError(res.error.message);
  }

  return (
    <div className="w-full max-w-sm space-y-5 rounded-lg border p-6">
      {broken ? (
        <>
          <h1 className="text-xl font-semibold tracking-tight">{"Can't connect this app"}</h1>
          <p className="text-sm text-muted-foreground">
            {problem ?? "This app is not registered. Remove it in the app and connect again."}
          </p>
          <p className="text-sm text-muted-foreground">Close this window and try again from the app.</p>
        </>
      ) : noSpace ? (
        <>
          <h1 className="text-xl font-semibold tracking-tight">{"Can't connect this app"}</h1>
          <p className="text-sm text-muted-foreground">You are not a member of any space yet.</p>
        </>
      ) : (
        <>
          <div className="space-y-1.5">
            <h1 className="text-xl font-semibold tracking-tight break-words">Connect {appName}</h1>
            <p className="text-sm text-muted-foreground">
              {appName} wants to use Sava TM as you. After you choose, you return to{" "}
              <span className="font-medium text-foreground">{appHost}</span>. The name is the app&apos;s own: allow only
              if you started this connection yourself.
            </p>
          </div>
          <div className="space-y-2">
            <Label htmlFor="consent-space">Space</Label>
            <Select
              items={Object.fromEntries(spaces.map((s) => [s.id, s.name]))}
              value={spaceId}
              onValueChange={(v) => {
                if (v !== null) setSpaceId(v);
              }}
            >
              <SelectTrigger id="consent-space" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {spaces.map((space) => (
                  <SelectItem key={space.id} value={space.id}>
                    {space.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label>Access</Label>
            <div role="radiogroup" aria-label="Access" className="flex flex-col gap-2">
              <ScopeOption label="Read-only" selected={scope === "READ"} onSelect={() => setScope("READ")} />
              <ScopeOption label="Read and write" selected={scope === "WRITE"} onSelect={() => setScope("WRITE")} />
            </div>
            <p className="text-xs text-muted-foreground">
              Read-only can look at tasks; read and write can also create and change them.
            </p>
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" disabled={pending} onClick={() => void onCancel()}>
              Cancel
            </Button>
            <Button disabled={pending} onClick={() => void onAllow()}>
              Allow
            </Button>
          </div>
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
        </>
      )}
      <p className="text-xs text-muted-foreground">Signed in as {signedInAs}</p>
    </div>
  );
}
