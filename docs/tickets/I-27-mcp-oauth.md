# I-27 · OAuth sign-in for the MCP server (Gemini web app and other chat apps)

**Sava TM task:** not created yet
**Model:** A (auth, schema, services), I for the consent and settings UI · **Blueprint:** Section 15 (15.1 names OAuth as the later step) · **Branch:** `develop`
**State:** written 2026-12-08, not started.

## The request

The owner wants to add Sava TM to the Gemini web app (Settings, Connected Apps, Custom apps). The "Connect to an MCP server" screen offers a URL,
an optional OAuth Client ID and Client secret, and "Copy redirect URI". `/api/mcp` accepts only a personal API token (`sava_pat_...`), so there is
nothing to enter.

## What the user gets

Paste `https://tm.sava.af/api/mcp` into a chat app, sign in to Sava TM, choose a space and Read-only or Read and write, and approve. The
connection is listed under Integrations, AI access, and can be revoked there. Personal API tokens keep working unchanged.

## Step 0: confirm before building

1. What Gemini actually sends, from Google's current documentation and a test against a server we know: dynamic client registration, a client id
   metadata document, or a hand-entered Client ID and secret; scopes; the `resource` parameter; the redirect URI.
2. Library or own code. `better-auth` (installed 1.7.6) is already the sign-in layer. Check whether its OAuth provider package supports what step 0.1
   finds and what it needs in the schema. A new dependency is allowed by this ticket only for that package. Record the choice and the reason here.
3. Whether the owner's Gemini account has Custom apps (the screenshot shows it does) and whether a connection made on the web also works on the phone.

## Decisions

1. **Authorization code flow with PKCE (S256) only.** No implicit or password grant.
2. **A grant is like a token today:** one user, one space, `READ` or `WRITE`, no new roles. Membership is re-checked on every call.
3. **Secrets are stored hashed.** Access tokens are short-lived (1 hour); refresh tokens rotate, and reuse of an old one revokes the grant.
4. **Redirect URIs are matched exactly** against the registered ones; `https` only.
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
- [ ] A Read-only grant cannot write
- [ ] Revoking the grant, or removing the member from the space, stops access on the next call
- [ ] Wrong PKCE verifier, reused code, expired code, unlisted redirect URI and reused refresh token are all refused (tests)
- [ ] Existing `sava_pat_` connections work unchanged
- [ ] `pnpm typecheck && pnpm lint && pnpm test`
- [ ] Reviewed by the Reviewer role; security review of the auth diff

The Gemini check needs a public HTTPS address, so it can only be done after a deploy (or through a staging address).
