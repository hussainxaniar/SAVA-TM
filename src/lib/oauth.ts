import { createHash } from "node:crypto";

// Section 19. Pure rules of the OAuth flow: which redirect addresses may register, PKCE,
// and the resource a client may ask for.

const GOOGLE_HOSTS = [
  "oauth-redirect.googleusercontent.com",
  "oauth-redirect-sandbox.googleusercontent.com",
  "oauth-redirect-test.googleusercontent.com",
];
const CLAUDE_HOSTS = ["claude.ai", "claude.com"];

/**
 * Only the callbacks of known chat apps (19.1). The query string is not allowed, so a
 * registered address is exactly where the code goes.
 */
export function isAllowedRedirectUri(value: string): boolean {
  if (value.length > 500) return false;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  if (url.protocol !== "https:" || url.username || url.password || url.port || url.hash || url.search) return false;
  if (url.href !== value) return false; // no "..", upper-case host or other spellings
  if (GOOGLE_HOSTS.includes(url.hostname)) return /^\/(r|a)\/[^/]+$/.test(url.pathname);
  if (CLAUDE_HOSTS.includes(url.hostname)) return url.pathname === "/api/mcp/auth_callback";
  if (url.hostname === "chatgpt.com") return /^\/connector(_platform_oauth_redirect|\/oauth\/[^/]+)$/.test(url.pathname);
  return false;
}

/** RFC 7636: 43 to 128 unreserved characters. */
const VERIFIER = /^[A-Za-z0-9\-._~]{43,128}$/;

export function pkceChallenge(verifier: string): string {
  return createHash("sha256").update(verifier).digest("base64url");
}

export function verifyPkce(verifier: string, challenge: string): boolean {
  return VERIFIER.test(verifier) && pkceChallenge(verifier) === challenge;
}

/** An S256 challenge is 32 bytes in base64url. */
export const isPkceChallenge = (value: string) => /^[A-Za-z0-9_-]{43}$/.test(value);

/** The `resource` parameter (RFC 8707), when sent, must name this server's MCP endpoint. */
export function isOurResource(resource: string | null | undefined, origin: string): boolean {
  if (!resource) return true;
  const trimmed = resource.replace(/\/$/, "");
  return trimmed === `${origin}/api/mcp` || trimmed === origin;
}
