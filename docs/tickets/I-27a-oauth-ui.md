# I-27a · Consent card and connected apps list

**Model:** I (GLM 5.3 Flash) · **Sections:** blueprint 19.4, 15.5

> Do not open image files (.jpg/.png): the implementer cannot read images and the session fails.

## Architect part (done)

- `src/app/oauth/authorize/page.tsx` renders `<ConsentCard>` from `@/components/oauth/consent-card` (that file does not exist yet).
- `src/server/actions/oauth.ts`: `approveAuthorizationAction({ params, spaceId, scope })` and `denyAuthorizationAction({ params })`, both returning
  `ActionResult<{ url: string }>`; `revokeOAuthGrantAction({ grantId })` returning `ActionResult<void>` (it refreshes the page itself).
- `listOAuthGrants(ctx, { spaceId })` in `@/server/services/oauth` returns `OAuthGrantDTO[]` (`@/server/services/types`):
  `{ id, appName, appHost, scope: "READ"|"WRITE", lastUsedAt: string|null, createdAt: string, owner: { id, name, image }, mine }`.
- `AuthorizationParams` is a type in `@/server/services/oauth` (import it with `import type` only).

## Implementer handoff

    Ticket: this file
    Read: src/components/integrations/ai-access-card.tsx, src/components/integrations/ai-access-secret.tsx, src/app/(app)/s/[spaceId]/integrations/page.tsx
    Files to touch: src/components/oauth/consent-card.tsx (new), src/components/integrations/connected-apps.tsx (new),
                    src/components/integrations/ai-access-card.tsx, src/app/(app)/s/[spaceId]/integrations/page.tsx
    Files you may read: anything under src/
    Do not touch: prisma/, src/server/, src/lib/, src/app/oauth/, src/components/ui/, tests/

## What to build

1. `consent-card.tsx`, a client component, named export `ConsentCard`, props:
   `{ params: AuthorizationParams; appName: string | null; appHost: string | null; problem: string | null; spaces: { id: string; name: string }[]; signedInAs: string }`.
   - Container: `w-full max-w-sm space-y-5 rounded-lg border p-6`.
   - If `problem` is not null (or `appName` is null): heading "Can't connect this app", the problem text, and "Close this window and try again from the app." Nothing else.
   - If `spaces` is empty: heading "Can't connect this app", "You are not a member of any space yet."
   - Otherwise: heading `Connect {appName}` (`text-xl font-semibold tracking-tight break-words`), then the line
     "{appName} wants to use Sava TM as you. After you choose, you return to **{appHost}**." (`text-sm text-muted-foreground`, the host in `font-medium text-foreground`).
   - A "Space" field: `Label` + `Select` (the Base UI one: it needs the `items` prop, see how `ai-access-secret.tsx` uses it), items are space id to name, default the first space.
   - An "Access" radio group with "Read-only" and "Read and write" (default "Read and write"), same look and help text as `ScopeOption` in `ai-access-secret.tsx`.
     Copy that small component into this file rather than changing the other file.
   - Footer: `Cancel` (outline) and `Allow` buttons, right aligned.
   - Allow calls `approveAuthorizationAction`, Cancel calls `denyAuthorizationAction`. On `ok`, `window.location.assign(res.data.url)` and keep both
     buttons disabled (the page is leaving). On error, show `res.error.message` in a `role="alert"` paragraph (`text-sm text-destructive`) and enable them again.
   - Below the buttons: "Signed in as {signedInAs}" (`text-xs text-muted-foreground`).
2. `connected-apps.tsx`, a client component, named export `ConnectedApps`, prop `{ grants: OAuthGrantDTO[] }`.
   - Renders nothing when `grants` is empty. Otherwise a sub-heading "Connected apps" (`text-sm font-medium`) and a `divide-y rounded-lg border` list
     in a `space-y-2` wrapper.
   - Each row copies the layout of `TokenRow` in `ai-access-card.tsx`: app name, scope `Badge` ("Read-only" / "Read and write"), owner name when not `mine`;
     on the right the app host, "Last used … ago" or "Never used", "Connected MMM d, yyyy", and a `Revoke` button with the same confirm `AlertDialog`
     (title `Disconnect {appName}?`, description "The app loses access immediately.", action "Disconnect") calling `revokeOAuthGrantAction`; toast the error.
3. `ai-access-card.tsx`: `AiAccessCard` gets a prop `grants: OAuthGrantDTO[]`. Render `<ConnectedApps grants={grants} />` after the token list.
   Change the explanation text to: "Tokens let an AI assistant (Claude, for example) read and create tasks as you in this space. Chat apps such as Gemini
   connect with the address below and ask you to sign in." and under it show the address `<origin>/api/mcp` in `font-mono text-xs break-all`.
   The origin is not known on the server render: use `useSyncExternalStore(() => () => {}, () => window.location.origin, () => "")` and show the line only when it is not empty.
4. The integrations page also loads `listOAuthGrants({ userId: user.id }, { spaceId })` in the same `Promise.all` and passes `grants`.

Use theme tokens only (no hex colors), Tabler icons if any, no new dependencies.

## Acceptance

- [x] The consent card shows the three states (problem, no space, form)
- [x] Connected apps are listed under AI access and can be disconnected
- [x] `pnpm typecheck && pnpm lint && pnpm test` pass with no warnings
