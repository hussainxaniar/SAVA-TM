import { appOrigin } from "@/lib/app-origin";
import { isOurResource } from "@/lib/oauth";
import { allowOAuthRequest } from "../mcp/rate-limit";
import {
  OAuthError,
  exchangeCode,
  refreshAccess,
  registerClient,
  revokeToken,
  type ClientCredentials,
  type TokenResponse,
} from "../services/oauth";

// Section 19.3. The HTTP side of OAuth: parsing, client authentication, rate limits and the
// two metadata documents. No body or header is ever logged.

const MAX_BODY_BYTES = 16_000;
// Per caller address and minute. Token calls are generous: a chat app's servers share addresses.
const REGISTER_LIMIT = 20;
const TOKEN_LIMIT = 600;

export const requestOrigin = (req: Request) => appOrigin(new URL(req.url).origin);

function json(status: number, body: unknown, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", "cache-control": "no-store", ...headers },
  });
}

function failure(e: unknown): Response {
  if (e instanceof OAuthError) {
    const challenge: Record<string, string> = e.status === 401 ? { "www-authenticate": 'Basic realm="sava-tm"' } : {};
    return json(e.status, { error: e.code, error_description: e.message }, challenge);
  }
  console.error("oauth request failed", e instanceof Error ? e.message : e);
  return json(500, { error: "server_error" });
}

function limit(key: string, max: number) {
  if (!allowOAuthRequest(key, max)) throw new OAuthError("temporarily_unavailable", "Too many requests", 429);
}

const clientIp = (req: Request) =>
  req.headers.get("cf-connecting-ip") ?? req.headers.get("x-forwarded-for")?.split(",")[0].trim() ?? "unknown";

/** Reads at most MAX_BODY_BYTES: an oversized body is refused without being buffered. */
async function readBody(req: Request): Promise<string> {
  const tooLarge = () => new OAuthError("invalid_request", "Request too large", 413);
  if (Number(req.headers.get("content-length") ?? 0) > MAX_BODY_BYTES) throw tooLarge();
  const chunks: Uint8Array[] = [];
  let size = 0;
  const reader = req.body?.getReader();
  while (reader) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_BODY_BYTES) {
      await reader.cancel();
      throw tooLarge();
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks).toString("utf8");
}

/** The form fields, with client credentials from the Basic header taking the place of body ones. */
async function readForm(req: Request) {
  const form = new URLSearchParams(await readBody(req));
  const field = (name: string) => form.get(name) ?? undefined;
  const credentials: ClientCredentials = { clientId: field("client_id"), clientSecret: field("client_secret") };
  const basic = /^Basic\s+(\S+)$/i.exec(req.headers.get("authorization") ?? "")?.[1];
  if (basic) {
    const decoded = Buffer.from(basic, "base64").toString("utf8");
    const colon = decoded.indexOf(":");
    if (colon > 0) {
      try {
        credentials.clientId = decodeURIComponent(decoded.slice(0, colon));
        credentials.clientSecret = decodeURIComponent(decoded.slice(colon + 1));
      } catch {
        throw new OAuthError("invalid_client", "Malformed credentials", 401);
      }
    }
  }
  return { field, credentials };
}

export async function handleRegister(req: Request): Promise<Response> {
  try {
    limit(`register:${clientIp(req)}`, REGISTER_LIMIT);
    let body: Record<string, unknown>;
    try {
      body = JSON.parse(await readBody(req));
    } catch (e) {
      if (e instanceof OAuthError) throw e;
      throw new OAuthError("invalid_client_metadata", "The body must be JSON");
    }
    const uris = body?.redirect_uris;
    if (!Array.isArray(uris) || !uris.every((u) => typeof u === "string")) {
      throw new OAuthError("invalid_redirect_uri", "redirect_uris is required");
    }
    const client = await registerClient({
      redirectUris: uris,
      clientName: typeof body.client_name === "string" ? body.client_name : undefined,
      authMethod: typeof body.token_endpoint_auth_method === "string" ? body.token_endpoint_auth_method : undefined,
    });
    return json(201, {
      client_id: client.clientId,
      client_id_issued_at: Math.floor(client.issuedAt.getTime() / 1000),
      ...(client.clientSecret ? { client_secret: client.clientSecret, client_secret_expires_at: 0 } : {}),
      client_name: client.name,
      redirect_uris: client.redirectUris,
      token_endpoint_auth_method: client.authMethod,
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
      scope: "mcp",
    });
  } catch (e) {
    return failure(e);
  }
}

const tokenBody = (t: TokenResponse) => ({
  access_token: t.accessToken,
  token_type: "Bearer",
  expires_in: t.expiresIn,
  refresh_token: t.refreshToken,
  scope: "mcp",
});

export async function handleToken(req: Request): Promise<Response> {
  try {
    limit(`token:${clientIp(req)}`, TOKEN_LIMIT);
    const { field, credentials } = await readForm(req);
    if (!isOurResource(field("resource"), requestOrigin(req))) {
      throw new OAuthError("invalid_target", "Unknown resource");
    }
    switch (field("grant_type")) {
      case "authorization_code":
        return json(
          200,
          tokenBody(
            await exchangeCode({
              ...credentials,
              code: field("code"),
              redirectUri: field("redirect_uri"),
              codeVerifier: field("code_verifier"),
            }),
          ),
        );
      case "refresh_token":
        return json(200, tokenBody(await refreshAccess({ ...credentials, refreshToken: field("refresh_token") })));
      default:
        throw new OAuthError("unsupported_grant_type", "Use authorization_code or refresh_token");
    }
  } catch (e) {
    return failure(e);
  }
}

export async function handleRevoke(req: Request): Promise<Response> {
  try {
    limit(`revoke:${clientIp(req)}`, TOKEN_LIMIT);
    const { field, credentials } = await readForm(req);
    await revokeToken({ ...credentials, token: field("token") });
    return json(200, {});
  } catch (e) {
    return failure(e);
  }
}

const metadata = (body: unknown) => json(200, body, { "access-control-allow-origin": "*" });

export function protectedResourceMetadata(req: Request): Response {
  const origin = requestOrigin(req);
  return metadata({
    resource: `${origin}/api/mcp`,
    authorization_servers: [origin],
    scopes_supported: ["mcp"],
    bearer_methods_supported: ["header"],
    resource_name: "Sava TM",
  });
}

export function authorizationServerMetadata(req: Request): Response {
  const origin = requestOrigin(req);
  const authMethods = ["none", "client_secret_basic", "client_secret_post"];
  return metadata({
    issuer: origin,
    authorization_endpoint: `${origin}/oauth/authorize`,
    token_endpoint: `${origin}/api/oauth/token`,
    registration_endpoint: `${origin}/api/oauth/register`,
    revocation_endpoint: `${origin}/api/oauth/revoke`,
    response_types_supported: ["code"],
    grant_types_supported: ["authorization_code", "refresh_token"],
    code_challenge_methods_supported: ["S256"],
    token_endpoint_auth_methods_supported: authMethods,
    revocation_endpoint_auth_methods_supported: authMethods,
    scopes_supported: ["mcp"],
    authorization_response_iss_parameter_supported: true,
  });
}
