import { randomBytes } from "node:crypto";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { isAllowedRedirectUri, pkceChallenge } from "@/lib/oauth";
import { db } from "@/server/db";
import { handleMcpRequest } from "@/server/mcp/handler";
import { resetRateLimit } from "@/server/mcp/rate-limit";
import { authorizationServerMetadata, handleRegister, handleToken, protectedResourceMetadata } from "@/server/oauth/http";
import {
  approveAuthorization,
  checkAuthorization,
  denyAuthorization,
  exchangeCode,
  listOAuthGrants,
  refreshAccess,
  registerClient,
  resolveOAuthToken,
  revokeOAuthGrant,
  revokeToken,
} from "@/server/services/oauth";
import { removeMember } from "@/server/services/spaces";
import { makeSpace, makeUser, resetDb } from "../helpers/db";

const ORIGIN = "https://tm.example.test";
const CALLBACK = "https://oauth-redirect.googleusercontent.com/r/user_bound_custom-mcp-abc";
const as = (userId: string) => ({ userId });

let s: Awaited<ReturnType<typeof makeSpace<"owner" | "member" | "other">>>;

beforeAll(async () => {
  await resetDb();
  process.env.APP_URL = ORIGIN;
});
beforeEach(async () => {
  resetRateLimit();
  s = await makeSpace({ owner: "OWNER", member: "MEMBER", other: "MEMBER" });
});

const verifier = () => randomBytes(32).toString("base64url");

const register = (authMethod = "client_secret_basic") =>
  registerClient({ clientName: "Gemini", redirectUris: [CALLBACK], authMethod });

type Client = Awaited<ReturnType<typeof register>>;
const creds = (c: Client) => ({ clientId: c.clientId, clientSecret: c.clientSecret ?? undefined });

const params = (c: Client, v: string) => ({
  responseType: "code",
  clientId: c.clientId,
  redirectUri: CALLBACK,
  state: "xyz",
  codeChallenge: pkceChallenge(v),
  codeChallengeMethod: "S256",
  resource: `${ORIGIN}/api/mcp`,
});

async function approve(c: Client, v: string, scope: "READ" | "WRITE" = "WRITE", userId = s.users.member.id) {
  const url = await approveAuthorization(as(userId), { params: params(c, v), spaceId: s.space.id, scope }, ORIGIN);
  return new URL(url).searchParams.get("code")!;
}

async function connect(authMethod?: string, scope: "READ" | "WRITE" = "WRITE") {
  const client = await register(authMethod);
  const v = verifier();
  const code = await approve(client, v, scope);
  const tokens = await exchangeCode({ ...creds(client), code, redirectUri: CALLBACK, codeVerifier: v });
  return { client, tokens };
}

async function mcp(token: string, method: string, args?: unknown) {
  const res = await handleMcpRequest(
    new Request(`${ORIGIN}/api/mcp`, {
      method: "POST",
      headers: {
        authorization: `Bearer ${token}`,
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
      },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params: args ?? {} }),
    }),
  );
  return { status: res.status, headers: res.headers, body: await res.json() };
}

describe("redirect addresses", () => {
  it("allows only the callbacks of known chat apps", () => {
    for (const ok of [
      CALLBACK,
      "https://oauth-redirect-sandbox.googleusercontent.com/a/user_bound_custom-mcp-abc",
      "https://claude.ai/api/mcp/auth_callback",
      "https://chatgpt.com/connector_platform_oauth_redirect",
    ]) {
      expect(isAllowedRedirectUri(ok), ok).toBe(true);
    }
    for (const bad of [
      "https://evil.example/r/abc",
      "http://oauth-redirect.googleusercontent.com/r/abc",
      "https://oauth-redirect.googleusercontent.com.evil.example/r/abc",
      "https://user@oauth-redirect.googleusercontent.com/r/abc",
      "https://oauth-redirect.googleusercontent.com/r/abc?next=https://evil.example",
      "https://oauth-redirect.googleusercontent.com/r/../x",
      "https://oauth-redirect.googleusercontent.com/other",
      "https://claude.ai/somewhere",
      "not a url",
    ]) {
      expect(isAllowedRedirectUri(bad), bad).toBe(false);
    }
  });
});

describe("registration", () => {
  it("stores only the secret's hash; a public client gets none", async () => {
    const c = await register();
    expect(c.clientSecret).toMatch(/^sava_ocs_/);
    const row = await db.oAuthClient.findUniqueOrThrow({ where: { id: c.clientId } });
    expect(JSON.stringify(row)).not.toContain(c.clientSecret!);
    expect((await register("none")).clientSecret).toBeNull();
  });

  it("keeps an unfinished registration for 30 days and one with a pending code", async () => {
    const old = await register();
    await registerClient({ redirectUris: [CALLBACK] }, new Date(Date.now() + 2 * 86_400_000));
    expect(await db.oAuthClient.findUnique({ where: { id: old.clientId } })).not.toBeNull();
    await registerClient({ redirectUris: [CALLBACK] }, new Date(Date.now() + 31 * 86_400_000));
    expect(await db.oAuthClient.findUnique({ where: { id: old.clientId } })).toBeNull();
  });

  it("does not split an emoji when it shortens a name", async () => {
    const c = await registerClient({ redirectUris: [CALLBACK], clientName: `${"a".repeat(59)}\u{1F600}b` });
    expect(Array.from(c.name)).toHaveLength(60);
  });

  it("refuses unknown redirect addresses (one bad entry fails the lot) and auth methods", async () => {
    await expect(registerClient({ redirectUris: [CALLBACK, "https://evil.example/cb"] })).rejects.toMatchObject({
      code: "invalid_redirect_uri",
    });
    await expect(registerClient({ redirectUris: [] })).rejects.toMatchObject({ code: "invalid_redirect_uri" });
    await expect(register("private_key_jwt")).rejects.toMatchObject({ code: "invalid_client_metadata" });
  });
});

describe("consent", () => {
  it("refuses a wrong redirect, missing PKCE, another resource and a non-member", async () => {
    const c = await register();
    const p = params(c, verifier());
    for (const bad of [
      { clientId: "nope" },
      { redirectUri: "https://claude.ai/api/mcp/auth_callback" },
      { responseType: "token" },
      { codeChallengeMethod: "plain" },
      { codeChallenge: undefined },
      { resource: "https://other.example/api/mcp" },
    ]) {
      await expect(checkAuthorization({ ...p, ...bad }, ORIGIN)).rejects.toMatchObject({ code: "VALIDATION" });
    }
    const stranger = await makeUser("Stranger");
    await expect(
      approveAuthorization(as(stranger.id), { params: p, spaceId: s.space.id, scope: "READ" }, ORIGIN),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("returns the code or the refusal with state and issuer", async () => {
    const c = await register();
    const p = params(c, verifier());
    const allowed = new URL(await approveAuthorization(as(s.users.member.id), { params: p, spaceId: s.space.id, scope: "READ" }, ORIGIN));
    expect(allowed.origin + allowed.pathname).toBe(CALLBACK);
    expect(allowed.searchParams.get("state")).toBe("xyz");
    expect(allowed.searchParams.get("iss")).toBe(ORIGIN);
    const denied = new URL(await denyAuthorization(p, ORIGIN));
    expect(denied.searchParams.get("error")).toBe("access_denied");
    expect(denied.searchParams.get("code")).toBeNull();
  });
});

describe("code exchange", () => {
  it("refuses a wrong secret, verifier or redirect, and an expired code", async () => {
    const client = await register();
    const v = verifier();
    const code = await approve(client, v);
    const good = { ...creds(client), code, redirectUri: CALLBACK, codeVerifier: v };
    await expect(exchangeCode({ ...good, clientSecret: "wrong" })).rejects.toMatchObject({ code: "invalid_client" });
    await expect(exchangeCode({ ...good, codeVerifier: verifier() })).rejects.toMatchObject({ code: "invalid_grant" });
    await expect(exchangeCode({ ...good, redirectUri: `${CALLBACK}x` })).rejects.toMatchObject({ code: "invalid_grant" });
    await expect(exchangeCode(good, new Date(Date.now() + 6 * 60_000))).rejects.toMatchObject({ code: "invalid_grant" });
    // Another client cannot use it either.
    await expect(exchangeCode({ ...good, ...creds(await register()) })).rejects.toMatchObject({ code: "invalid_grant" });
  });

  it("revokes the grant when a code is used twice", async () => {
    const client = await register();
    const v = verifier();
    const code = await approve(client, v);
    const good = { ...creds(client), code, redirectUri: CALLBACK, codeVerifier: v };
    const first = await exchangeCode(good);
    await expect(exchangeCode(good)).rejects.toMatchObject({ code: "invalid_grant" });
    expect(await resolveOAuthToken(first.accessToken)).toBeNull();
  });

  it("replaces the earlier grant when the same app is approved again", async () => {
    const first = await connect();
    const v = verifier();
    const code = await approve(first.client, v);
    await exchangeCode({ ...creds(first.client), code, redirectUri: CALLBACK, codeVerifier: v });
    expect(await resolveOAuthToken(first.tokens.accessToken)).toBeNull();
    expect(await listOAuthGrants(as(s.users.member.id), { spaceId: s.space.id })).toHaveLength(1);
  });
});

describe("requests arriving together", () => {
  it("leaves no grant when one code is sent twice", async () => {
    const client = await register();
    const v = verifier();
    const code = await approve(client, v);
    const good = { ...creds(client), code, redirectUri: CALLBACK, codeVerifier: v };
    const results = await Promise.allSettled([exchangeCode(good), exchangeCode(good)]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(await listOAuthGrants(as(s.users.member.id), { spaceId: s.space.id })).toHaveLength(0);
  });

  it("keeps one live grant when two codes are exchanged at once", async () => {
    const client = await register();
    const codes = [verifier(), verifier()];
    const issued = [await approve(client, codes[0]), await approve(client, codes[1])];
    await Promise.all(
      codes.map((v, i) => exchangeCode({ ...creds(client), code: issued[i], redirectUri: CALLBACK, codeVerifier: v })),
    );
    expect(await listOAuthGrants(as(s.users.member.id), { spaceId: s.space.id })).toHaveLength(1);
  });
});

describe("refresh", () => {
  it("keeps the refresh token of a client with a secret", async () => {
    const { client, tokens } = await connect();
    const next = await refreshAccess({ ...creds(client), refreshToken: tokens.refreshToken });
    expect(next.refreshToken).toBe(tokens.refreshToken);
    expect(next.accessToken).not.toBe(tokens.accessToken);
    expect(await resolveOAuthToken(next.accessToken)).not.toBeNull();
  });

  it("rotates for a public client and revokes everything when the old one returns", async () => {
    const { client, tokens } = await connect("none");
    const next = await refreshAccess({ ...creds(client), refreshToken: tokens.refreshToken });
    expect(next.refreshToken).not.toBe(tokens.refreshToken);
    const third = await refreshAccess({ ...creds(client), refreshToken: next.refreshToken });
    // An immediate retry is refused but harmless.
    await expect(refreshAccess({ ...creds(client), refreshToken: next.refreshToken })).rejects.toMatchObject({
      code: "invalid_grant",
    });
    expect(await resolveOAuthToken(third.accessToken)).not.toBeNull();
    // Two rotations later, the first token is still recognised as stolen.
    const later = new Date(Date.now() + 60_000);
    await expect(refreshAccess({ ...creds(client), refreshToken: tokens.refreshToken }, later)).rejects.toMatchObject({
      code: "invalid_grant",
    });
    expect(await resolveOAuthToken(third.accessToken)).toBeNull();
  });

  it("expires after 90 days without use", async () => {
    const { client, tokens } = await connect();
    const later = new Date(Date.now() + 91 * 86_400_000);
    await expect(refreshAccess({ ...creds(client), refreshToken: tokens.refreshToken }, later)).rejects.toMatchObject({
      code: "invalid_grant",
    });
  });
});

describe("access and revocation", () => {
  it("expires after an hour", async () => {
    const { tokens } = await connect();
    expect(await resolveOAuthToken(tokens.accessToken, new Date(Date.now() + 3_601_000))).toBeNull();
  });

  it("works on /api/mcp with the approved scope", async () => {
    const { tokens } = await connect(undefined, "READ");
    const list = await mcp(tokens.accessToken, "tools/list");
    expect(list.status).toBe(200);
    const names = list.body.result.tools.map((t: { name: string }) => t.name);
    expect(names).toContain("list_projects");
    expect(names).not.toContain("create_task");
  });

  it("points an unauthenticated MCP request at the resource metadata", async () => {
    const res = await mcp("nonsense", "tools/list");
    expect(res.status).toBe(401);
    expect(res.headers.get("www-authenticate")).toContain(
      `resource_metadata="${ORIGIN}/.well-known/oauth-protected-resource/api/mcp"`,
    );
  });

  it("stops at once when the member is removed, the person revokes or the app revokes", async () => {
    const removed = await connect();
    await removeMember(as(s.users.owner.id), { spaceId: s.space.id, userId: s.users.member.id });
    expect((await mcp(removed.tokens.accessToken, "tools/list")).status).toBe(401);
    await expect(
      refreshAccess({ ...creds(removed.client), refreshToken: removed.tokens.refreshToken }),
    ).rejects.toMatchObject({ code: "invalid_grant" });

    s = await makeSpace({ owner: "OWNER", member: "MEMBER", other: "MEMBER" });
    const mine = await connect();
    const [grant] = await listOAuthGrants(as(s.users.member.id), { spaceId: s.space.id });
    expect(grant).toMatchObject({ appName: "Gemini", appHost: "oauth-redirect.googleusercontent.com", mine: true });
    expect(await listOAuthGrants(as(s.users.other.id), { spaceId: s.space.id })).toHaveLength(0);
    await expect(revokeOAuthGrant(as(s.users.other.id), { grantId: grant.id })).rejects.toMatchObject({ code: "NOT_FOUND" });
    await revokeOAuthGrant(as(s.users.owner.id), { grantId: grant.id });
    expect(await resolveOAuthToken(mine.tokens.accessToken)).toBeNull();

    const byApp = await connect();
    await revokeToken({ ...creds(byApp.client), token: byApp.tokens.refreshToken });
    expect(await resolveOAuthToken(byApp.tokens.accessToken)).toBeNull();
  });
});

describe("HTTP", () => {
  it("publishes metadata for this origin", async () => {
    const req = new Request(`${ORIGIN}/.well-known/oauth-authorization-server`);
    const server = await authorizationServerMetadata(req).json();
    expect(server).toMatchObject({
      issuer: ORIGIN,
      registration_endpoint: `${ORIGIN}/api/oauth/register`,
      code_challenge_methods_supported: ["S256"],
    });
    const resource = await protectedResourceMetadata(req).json();
    expect(resource).toMatchObject({ resource: `${ORIGIN}/api/mcp`, authorization_servers: [ORIGIN] });
  });

  it("registers and exchanges a code with Basic authentication", async () => {
    const registered = await handleRegister(
      new Request(`${ORIGIN}/api/oauth/register`, {
        method: "POST",
        body: JSON.stringify({ client_name: "Gemini", redirect_uris: [CALLBACK], scope: "mcp offline_access" }),
      }),
    );
    expect(registered.status).toBe(201);
    const body = await registered.json();
    const client = {
      clientId: body.client_id as string,
      clientSecret: body.client_secret as string,
      name: "Gemini",
      redirectUris: [CALLBACK],
      authMethod: "client_secret_basic",
      issuedAt: new Date(),
    };
    const v = verifier();
    const code = await approve(client, v);
    const res = await handleToken(
      new Request(`${ORIGIN}/api/oauth/token`, {
        method: "POST",
        headers: {
          authorization: `Basic ${Buffer.from(`${client.clientId}:${client.clientSecret}`).toString("base64")}`,
          "content-type": "application/x-www-form-urlencoded",
        },
        body: new URLSearchParams({ grant_type: "authorization_code", code, redirect_uri: CALLBACK, code_verifier: v }).toString(),
      }),
    );
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toMatchObject({ token_type: "Bearer", expires_in: 3600 });
  });

  it("limits token calls by address and refuses oversized or foreign-resource ones", async () => {
    const call = (body: string, ip = "10.0.0.1") =>
      handleToken(new Request(`${ORIGIN}/api/oauth/token`, { method: "POST", headers: { "cf-connecting-ip": ip }, body }));
    expect((await call("x".repeat(20_000))).status).toBe(413);
    expect(await (await call("grant_type=refresh_token&resource=https://other.example")).json()).toMatchObject({
      error: "invalid_target",
    });
    const unknown = await call("grant_type=refresh_token&client_id=nope");
    expect(unknown.status).toBe(401);
    expect(unknown.headers.get("www-authenticate")).toContain("Basic");
    let last = 0;
    for (let i = 0; i < 601; i++) last = (await call(`grant_type=x&client_id=${i}`, "10.0.0.2")).status;
    expect(last).toBe(429);
  });

  it("answers protocol errors as JSON", async () => {
    const bad = await handleRegister(new Request(`${ORIGIN}/api/oauth/register`, { method: "POST", body: "{" }));
    expect(bad.status).toBe(400);
    const grant = await handleToken(
      new Request(`${ORIGIN}/api/oauth/token`, { method: "POST", body: "grant_type=password" }),
    );
    expect(await grant.json()).toMatchObject({ error: "unsupported_grant_type" });
  });
});
