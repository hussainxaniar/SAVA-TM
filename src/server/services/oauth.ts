import { randomBytes } from "node:crypto";
import type { ApiTokenScope, OAuthClientAuth, Prisma } from "@prisma/client";
import { db } from "../db";
import { AppError } from "../errors";
import { PERMISSIONS, hasRole, requireMember } from "../guards";
import { isAllowedRedirectUri, isOurResource, isPkceChallenge, verifyPkce } from "@/lib/oauth";
import { hashToken } from "./api-tokens";
import type { Ctx, OAuthGrantDTO } from "./types";

/*
 * Section 19. OAuth for the MCP endpoint: registration, consent, code exchange, refresh and
 * revocation. Every secret is 32 random bytes and only its SHA-256 is stored. Nothing here
 * logs a code or a token.
 */

export const ACCESS_PREFIX = "sava_oat_";
export const REFRESH_PREFIX = "sava_ort_";
const CODE_PREFIX = "sava_oac_";
const SECRET_PREFIX = "sava_ocs_";

export const ACCESS_TTL_S = 3600;
const CODE_TTL_MS = 5 * 60_000;
const REFRESH_TTL_MS = 90 * 86_400_000;
// Apps register once and may be approved much later, so unfinished registrations are kept a while.
const UNUSED_CLIENT_TTL_MS = 30 * 86_400_000;
const OLD_CODE_TTL_MS = 86_400_000;
// A just-rotated refresh token coming back is a retry, not theft: refused, but the grant stays.
const ROTATION_GRACE_MS = 30_000;
const MAX_STATE = 8000;
const LAST_USED_THROTTLE_MS = 60_000;
const MAX_REDIRECT_URIS = 10;

/** A protocol error as RFC 6749 / 7591 spell it; the HTTP layer turns it into JSON. */
export class OAuthError extends Error {
  constructor(
    public code: string,
    message: string,
    public status = 400,
  ) {
    super(message);
  }
}

const secret = (prefix: string) => prefix + randomBytes(32).toString("base64url");

const AUTH_METHODS: Record<string, OAuthClientAuth> = {
  none: "NONE",
  client_secret_basic: "SECRET_BASIC",
  client_secret_post: "SECRET_POST",
};

// ---------- Registration ----------

export type RegisteredClient = {
  clientId: string;
  clientSecret: string | null;
  name: string;
  redirectUris: string[];
  authMethod: string;
  issuedAt: Date;
};

export async function registerClient(
  input: { clientName?: string; redirectUris: string[]; authMethod?: string },
  now = new Date(),
): Promise<RegisteredClient> {
  const uris = [...new Set(input.redirectUris)];
  if (uris.length === 0 || uris.length > MAX_REDIRECT_URIS || !uris.every(isAllowedRedirectUri)) {
    throw new OAuthError("invalid_redirect_uri", "This server only connects to known chat apps");
  }
  const method = input.authMethod ?? "client_secret_basic"; // the RFC 7591 default
  const authMethod = AUTH_METHODS[method];
  if (!authMethod) throw new OAuthError("invalid_client_metadata", "Unsupported token_endpoint_auth_method");
  const name = (input.clientName ?? "").replace(/\p{C}/gu, "").trim();
  const shortName = Array.from(name).slice(0, 60).join("") || "Unnamed app"; // never splits an emoji

  // Registrations nobody finished are cleared out here, so open registration cannot pile up rows.
  await db.oAuthClient.deleteMany({
    where: {
      createdAt: { lt: new Date(now.getTime() - UNUSED_CLIENT_TTL_MS) },
      grants: { none: {} },
      codes: { none: { expiresAt: { gt: now } } },
    },
  });

  const clientSecret = authMethod === "NONE" ? null : secret(SECRET_PREFIX);
  const row = await db.oAuthClient.create({
    data: { name: shortName, redirectUris: uris, authMethod, secretHash: clientSecret && hashToken(clientSecret) },
  });
  return { clientId: row.id, clientSecret, name: shortName, redirectUris: uris, authMethod: method, issuedAt: row.createdAt };
}

// ---------- Consent ----------

export type AuthorizationParams = {
  responseType?: string;
  clientId?: string;
  redirectUri?: string;
  state?: string;
  codeChallenge?: string;
  codeChallengeMethod?: string;
  resource?: string;
};

export type CheckedAuthorization = {
  clientId: string;
  clientName: string;
  redirectUri: string;
  redirectHost: string;
  state: string | null;
  codeChallenge: string;
};

/** Validates an authorization request. A failure is shown to the person and never redirected. */
export async function checkAuthorization(params: AuthorizationParams, origin: string): Promise<CheckedAuthorization> {
  const client = params.clientId ? await db.oAuthClient.findUnique({ where: { id: params.clientId } }) : null;
  if (!client) throw new AppError("VALIDATION", "This app is not registered. Remove it in the app and connect again.");
  const redirectUri = params.redirectUri ?? "";
  if (!client.redirectUris.includes(redirectUri) || !isAllowedRedirectUri(redirectUri)) {
    throw new AppError("VALIDATION", "This app asked to return to an address it did not register.");
  }
  if (params.responseType !== "code") throw new AppError("VALIDATION", "This app asked for an unsupported sign-in type.");
  if (params.codeChallengeMethod !== "S256" || !isPkceChallenge(params.codeChallenge ?? "")) {
    throw new AppError("VALIDATION", "This app did not send the required security check (PKCE).");
  }
  if ((params.state?.length ?? 0) > MAX_STATE) throw new AppError("VALIDATION", "This app sent a request that is too long.");
  if (!isOurResource(params.resource, origin)) throw new AppError("VALIDATION", "This app asked for a different server.");
  return {
    clientId: client.id,
    clientName: client.name,
    redirectUri,
    redirectHost: new URL(redirectUri).host,
    state: params.state ?? null,
    codeChallenge: params.codeChallenge!,
  };
}

function backToClient(checked: CheckedAuthorization, origin: string, params: Record<string, string>): string {
  const url = new URL(checked.redirectUri);
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
  if (checked.state !== null) url.searchParams.set("state", checked.state);
  url.searchParams.set("iss", origin);
  return url.href;
}

/** The person pressed Allow: a single-use code for this space and scope. Returns where to send them. */
export async function approveAuthorization(
  ctx: Ctx,
  input: { params: AuthorizationParams; spaceId: string; scope: ApiTokenScope },
  origin: string,
  now = new Date(),
): Promise<string> {
  await requireMember(ctx.userId, input.spaceId);
  const checked = await checkAuthorization(input.params, origin);
  const code = secret(CODE_PREFIX);
  await db.oAuthCode.deleteMany({ where: { expiresAt: { lt: new Date(now.getTime() - OLD_CODE_TTL_MS) } } });
  await db.oAuthCode.create({
    data: {
      codeHash: hashToken(code),
      clientId: checked.clientId,
      userId: ctx.userId,
      spaceId: input.spaceId,
      scope: input.scope,
      redirectUri: checked.redirectUri,
      codeChallenge: checked.codeChallenge,
      expiresAt: new Date(now.getTime() + CODE_TTL_MS),
    },
  });
  return backToClient(checked, origin, { code });
}

/** The person pressed Cancel. */
export async function denyAuthorization(params: AuthorizationParams, origin: string): Promise<string> {
  return backToClient(await checkAuthorization(params, origin), origin, { error: "access_denied" });
}

// ---------- Tokens ----------

export type ClientCredentials = { clientId?: string; clientSecret?: string };

async function authenticateClient({ clientId, clientSecret }: ClientCredentials) {
  const client = clientId ? await db.oAuthClient.findUnique({ where: { id: clientId } }) : null;
  const ok = client && (client.authMethod === "NONE" || (!!clientSecret && hashToken(clientSecret) === client.secretHash));
  if (!client || !ok) throw new OAuthError("invalid_client", "Unknown client or wrong client secret", 401);
  return client;
}

export type TokenResponse = { accessToken: string; expiresIn: number; refreshToken: string };

type Tx = Prisma.TransactionClient;

async function issueAccessToken(tx: Tx, grantId: string, now: Date): Promise<string> {
  const accessToken = secret(ACCESS_PREFIX);
  await tx.oAuthAccessToken.deleteMany({ where: { grantId, expiresAt: { lte: now } } });
  await tx.oAuthAccessToken.create({
    data: { grantId, tokenHash: hashToken(accessToken), expiresAt: new Date(now.getTime() + ACCESS_TTL_S * 1000) },
  });
  return accessToken;
}

async function revokeGrants(tx: Tx, where: Prisma.OAuthGrantWhereInput, now: Date) {
  await tx.oAuthAccessToken.deleteMany({ where: { grant: where } });
  await tx.oAuthGrant.updateMany({ where: { ...where, revokedAt: null }, data: { revokedAt: now } });
}

const revokeGrantById = (grantId: string, now: Date) => db.$transaction((tx) => revokeGrants(tx, { id: grantId }, now));

const badGrant = (message: string) => new OAuthError("invalid_grant", message);

const isMember = async (spaceId: string, userId: string) =>
  !!(await db.spaceMember.findUnique({ where: { spaceId_userId: { spaceId, userId } } }));

export async function exchangeCode(
  input: ClientCredentials & { code?: string; redirectUri?: string; codeVerifier?: string },
  now = new Date(),
): Promise<TokenResponse> {
  const client = await authenticateClient(input);
  const code = input.code ? await db.oAuthCode.findUnique({ where: { codeHash: hashToken(input.code) } }) : null;
  if (!code || code.clientId !== client.id) throw badGrant("Unknown code");
  if (!code.usedAt) {
    if (code.expiresAt <= now) throw badGrant("Code expired");
    if (code.redirectUri !== input.redirectUri) throw badGrant("redirect_uri does not match");
    if (!verifyPkce(input.codeVerifier ?? "", code.codeChallenge)) throw badGrant("code_verifier does not match");
    if (!(await isMember(code.spaceId, code.userId))) throw badGrant("No access to that space");
  }

  const same = { clientId: client.id, userId: code.userId, spaceId: code.spaceId };
  const refreshToken = secret(REFRESH_PREFIX);
  const accessToken = await db.$transaction(async (tx) => {
    // One exchange at a time per client, user and space: "one live grant" and "a second use
    // revokes" both hold when requests arrive together.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`oauth:${client.id}:${code.userId}:${code.spaceId}`}))`;
    const current = await tx.oAuthCode.findUniqueOrThrow({ where: { id: code.id } });
    if (current.usedAt) {
      // A replayed code means it leaked. Returning (not throwing) commits the revocation.
      if (current.grantId) await revokeGrants(tx, { id: current.grantId }, now);
      return null;
    }
    await revokeGrants(tx, same, now); // approving again replaces the earlier grant
    const grant = await tx.oAuthGrant.create({
      data: {
        ...same,
        scope: code.scope,
        refreshHash: hashToken(refreshToken),
        refreshExpiresAt: new Date(now.getTime() + REFRESH_TTL_MS),
      },
    });
    await tx.oAuthCode.update({ where: { id: code.id }, data: { usedAt: now, grantId: grant.id } });
    return issueAccessToken(tx, grant.id, now);
  });
  if (!accessToken) throw badGrant("Code already used");
  return { accessToken, expiresIn: ACCESS_TTL_S, refreshToken };
}

export async function refreshAccess(
  input: ClientCredentials & { refreshToken?: string },
  now = new Date(),
): Promise<TokenResponse> {
  const client = await authenticateClient(input);
  const presented = input.refreshToken ?? "";
  const hash = hashToken(presented);
  const grant = await db.oAuthGrant.findFirst({ where: { clientId: client.id, refreshHash: hash } });
  if (!grant) {
    const used = await db.oAuthUsedRefresh.findUnique({ where: { tokenHash: hash }, include: { grant: true } });
    if (used && used.grant.clientId === client.id && now.getTime() - used.rotatedAt.getTime() > ROTATION_GRACE_MS) {
      await revokeGrantById(used.grantId, now); // an old token came back: someone else has a copy
    }
    throw badGrant("Unknown or used refresh token");
  }
  if (grant.revokedAt) throw badGrant("Revoked refresh token");
  if (grant.refreshExpiresAt <= now) throw badGrant("Refresh token expired");
  if (!(await isMember(grant.spaceId, grant.userId))) throw badGrant("No access to that space");

  const rotate = client.authMethod === "NONE";
  const refreshToken = rotate ? secret(REFRESH_PREFIX) : presented;
  const accessToken = await db.$transaction(async (tx) => {
    const updated = await tx.oAuthGrant.updateMany({
      where: { id: grant.id, refreshHash: hash, revokedAt: null },
      data: {
        refreshExpiresAt: new Date(now.getTime() + REFRESH_TTL_MS),
        ...(rotate ? { refreshHash: hashToken(refreshToken) } : {}),
      },
    });
    if (updated.count !== 1) throw badGrant("Refresh token already used");
    if (rotate) await tx.oAuthUsedRefresh.create({ data: { tokenHash: hash, grantId: grant.id, rotatedAt: now } });
    return issueAccessToken(tx, grant.id, now);
  });
  return { accessToken, expiresIn: ACCESS_TTL_S, refreshToken };
}

/** RFC 7009: either kind of token ends the grant. Unknown tokens succeed silently. */
export async function revokeToken(input: ClientCredentials & { token?: string }, now = new Date()): Promise<void> {
  const client = await authenticateClient(input);
  const hash = hashToken(input.token ?? "");
  const grant = await db.oAuthGrant.findFirst({
    where: {
      clientId: client.id,
      OR: [
        { refreshHash: hash },
        { usedRefreshTokens: { some: { tokenHash: hash } } },
        { accessTokens: { some: { tokenHash: hash } } },
      ],
    },
  });
  if (grant) await revokeGrantById(grant.id, now);
}

export type ResolvedAccess = { tokenId: string; userId: string; spaceId: string; scope: ApiTokenScope };

/** The grant behind an access token, or null. `tokenId` is the grant's id, so the rate limit is per grant. */
export async function resolveOAuthToken(raw: string, now = new Date()): Promise<ResolvedAccess | null> {
  if (!raw.startsWith(ACCESS_PREFIX) || raw.length > 200) return null;
  const row = await db.oAuthAccessToken.findUnique({ where: { tokenHash: hashToken(raw) }, include: { grant: true } });
  if (!row || row.expiresAt <= now || row.grant.revokedAt) return null;
  const { id, userId, spaceId, scope, lastUsedAt } = row.grant;
  if (!(await isMember(spaceId, userId))) return null;
  if (!lastUsedAt || now.getTime() - lastUsedAt.getTime() > LAST_USED_THROTTLE_MS) {
    await db.oAuthGrant.update({ where: { id }, data: { lastUsedAt: now } });
  }
  return { tokenId: id, userId, spaceId, scope };
}

// ---------- Connected apps ----------

/** The caller's connected apps in the space; Owner/Admin see every member's. */
export async function listOAuthGrants(ctx: Ctx, input: { spaceId: string }, now = new Date()): Promise<OAuthGrantDTO[]> {
  const member = await requireMember(ctx.userId, input.spaceId);
  const seeAll = hasRole(member.role, PERMISSIONS.manageInvites);
  const rows = await db.oAuthGrant.findMany({
    where: {
      spaceId: input.spaceId,
      revokedAt: null,
      refreshExpiresAt: { gt: now },
      ...(seeAll ? {} : { userId: ctx.userId }),
    },
    orderBy: { createdAt: "desc" },
    include: { client: true, user: { select: { id: true, name: true, image: true } } },
  });
  return rows.map((r) => ({
    id: r.id,
    appName: r.client.name,
    appHost: new URL(r.client.redirectUris[0]).host,
    scope: r.scope,
    lastUsedAt: r.lastUsedAt?.toISOString() ?? null,
    createdAt: r.createdAt.toISOString(),
    owner: r.user,
    mine: r.userId === ctx.userId,
  }));
}

/** Own connections, or any in the space for an Owner/Admin. Revoking twice is a no-op. */
export async function revokeOAuthGrant(ctx: Ctx, input: { grantId: string }): Promise<void> {
  const grant = await db.oAuthGrant.findUnique({ where: { id: input.grantId } });
  if (!grant) throw new AppError("NOT_FOUND", "Connection not found");
  const member = await requireMember(ctx.userId, grant.spaceId);
  if (grant.userId !== ctx.userId && !hasRole(member.role, PERMISSIONS.manageInvites)) {
    throw new AppError("NOT_FOUND", "Connection not found");
  }
  await revokeGrantById(grant.id, new Date());
}
