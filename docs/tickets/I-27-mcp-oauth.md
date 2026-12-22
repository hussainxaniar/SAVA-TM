# I-27 · OAuth sign-in for the MCP server (Gemini web app and other chat apps)

**Sava TM task:** "OAuth sign-in for the MCP server (Gemini web app and other chat apps)" (SAVA TM, Features)
**Model:** A (auth, schema, services), I for the consent and settings UI · **Blueprint:** Section 15 (15.1 names OAuth as the later step) · **Branch:** `develop`
**State:** built and tested locally 2026-12-09 on `develop`, not pushed; **not yet tried with the real Gemini app**; reviewed by Opus 2026-12-21 and fixed.

## The request

The owner wants to add Sava TM to the Gemini web app (Settings, Connected Apps, Custom apps). The "Connect to an MCP server" screen offers a URL,
an optional OAuth Client ID and Client secret, and "Copy redirect URI". `/api/mcp` accepts only a personal API token (`sava_pat_...`), so there is
nothing to enter.

## What the user gets

Paste `https://tm.sava.af/api/mcp` into a chat app, sign in to Sava TM, choose a space and Read-only or Read and write, and approve. The
connection is listed under Integrations, AI access, and can be revoked there. Personal API tokens keep working unchanged.

## Step 0 findings (2026-12-09)

- Google's documentation (developers.google.com/connected-apps/mcp/oauth): authorization code with PKCE, server metadata with a `registration_endpoint`
  (the Gemini app registers itself), six redirect forms on `oauth-redirect*.googleusercontent.com` (`/r/…`, `/a/…`), and the same refresh token returned
  on refresh. It says nothing about the client authentication method or the `resource` parameter, so the server accepts all three methods and a
  secret by header or body.
- **Own code, not a library:** better-auth's OAuth provider package needs better-auth 1.7.30 (installed 1.7.6) and does not bind a grant to one space with
  READ/WRITE. No new dependency.

## Decisions

1. **Authorization code flow with PKCE (S256) only.** No implicit or password grant.
2. **A grant is like a token today:** one user, one space, `READ` or `WRITE`, no new roles. Membership is re-checked on every call.
3. **Secrets are stored hashed.** Access tokens live 1 hour. Changed after step 0: a client with a secret keeps its refresh token (Google requires it); a
   public client's rotates and reuse revokes the grant. Both expire after 90 days without use.
4. **Redirect URIs are matched exactly** against the registered ones; only known chat apps (Gemini, Claude, ChatGPT) may register (blueprint 19.1).
5. **Consent is always shown** on a signed-in session, with the client's name and redirect host, and is protected against CSRF. A client's name is
   untrusted text.
6. **Signing in does not create accounts.** Invite-only sign-up (7.2.6) stays as it is.
7. **Attribution and limits are unchanged:** writes are `via: "mcp"`, the 120 requests per minute limit applies per grant, nothing is logged that
   contains a token or a code.

## Scope

| # | Part | Who |
| --- | --- | --- |
| 1 | Blueprint 15 update (15.1 decision, data, endpoints) before code | A |
| 2 | Schema and migration: client, grant, authorization code (short-lived, single use), tokens | A |
| 3 | Discovery: protected resource metadata and authorization server metadata under `/.well-known/`; the 401 from `/api/mcp` points to it in `WWW-Authenticate` | A |
| 4 | Register, authorize, token and revoke endpoints, rate limited; services for grants; `/api/mcp` accepts an OAuth access token as well as `sava_pat_` | A |
| 5 | Consent page (desktop and phone), and connected apps with Revoke in the AI access card | I, reviewed by A |

Check `originAllowed` in `src/server/mcp/handler.ts`: it rejects a foreign `Origin` header, which matters if a client calls from a browser.
`src/proxy.ts` does not match `/api/*` or `/.well-known/*`, so the consent page needs its own session check.

**Not in scope:** OAuth for anything but MCP, new MCP tools, a grant covering several spaces, an admin screen for clients, the team hub
(`mcp.sava.af`, a different service).

## Acceptance

- [ ] Gemini web app connects with the URL alone (or, if step 0 shows it cannot register itself, with a Client ID and secret created in Sava TM) and lists projects
- [x] A Read-only grant cannot write
- [x] Revoking the grant, or removing the member from the space, stops access on the next call
- [x] Wrong PKCE verifier, reused code, expired code, unlisted redirect URI and reused refresh token are all refused (tests)
- [x] Existing `sava_pat_` connections work unchanged
- [x] `pnpm typecheck && pnpm lint && pnpm test`
- [ ] Reviewed by the Reviewer role; security review of the auth diff

The Gemini check needs a public HTTPS address, so it can only be done after a deploy (or through a staging address).

## Completion record (2026-12-09)

- **Models:** architect part by Claude Sonnet 5.5 (CLAUDE.md names Opus for this role; hence the pending Opus review). UI by GLM 5.3 Flash, one dispatch
  (`I-27a-oauth-ui.md`).
- **Review fixes to the UI:** a misplaced doc comment; the connected app's name wrapping against its badge.
- **Checks:** typecheck, lint, 390 tests, production build, e2e 11/11.
- **Browser (local, seed user, Google's callback intercepted):** metadata, 401 pointer, registration, signed-out redirect to sign-in and back, consent at
  desktop and phone width, Allow, code exchange, `list_projects` with the access token, Connected apps, Disconnect then 401, Cancel, unknown client;
  no console errors.
- **Not verified:** the real Gemini, Claude or ChatGPT apps (needs the deploy); the Claude and ChatGPT callback addresses are from memory, not checked
  against their documentation; Google sign-in on the way to the consent page.

## Review (Opus subagent, 2026-12-21)

No authentication bypass, token theft without approval or cross-space access found. Fixed:

1. Token and revoke limits were keyed on an unauthenticated `client_id` in the MCP limiter's table: now by address, in a separate size-capped table; bodies
   are read with a hard cap.
2. Refresh reuse was missed after two rotations: every rotated hash is kept (`OAuthUsedRefresh`, migration `mcp_oauth_review`), with a 30 s grace for retries.
3. Simultaneous code exchanges could leave a replayed grant alive or two grants: one transaction under an advisory lock.
4. Unfinished registrations were deleted after 24 h: now 30 days, never with a pending code.
5. Older bug: `safeNext` allowed `/<tab>/host`, an open redirect after sign-in.
6. `resource` checked at the token endpoint; long `state`; emoji in a client name; `WWW-Authenticate` on 401; the consent page says the name is the app's own.

Left as is, to decide later:
- Narrow the Google callback path to `user_bound_custom-mcp-…` once a real Gemini connection confirms the form.
- Consent defaults to "Read and write"; "Read-only" would be the safer default.
- Re-adding a removed member revives their grant (API tokens behave the same).
- Claude registers anew on each connection, so old entries can stay under Connected apps.

**After deploying:** `APP_URL` must be `https://tm.sava.af`; Cloudflare must not challenge `/.well-known/*` or `POST /api/oauth/*`; the server should accept
traffic from Cloudflare only (the rate limit trusts `cf-connecting-ip`).

