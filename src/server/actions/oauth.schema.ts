import { z } from "zod";

// Section 19. Safe to import from client components.

const text = z.string().max(2000).optional();

export const authorizationParamsSchema = z.object({
  responseType: text,
  clientId: text,
  redirectUri: text,
  state: z.string().max(8000).optional(),
  codeChallenge: text,
  codeChallengeMethod: text,
  resource: text,
});

export const approveAuthorizationSchema = z.object({
  params: authorizationParamsSchema,
  spaceId: z.string().min(1),
  scope: z.enum(["READ", "WRITE"]),
});

export const denyAuthorizationSchema = z.object({ params: authorizationParamsSchema });

export const revokeOAuthGrantSchema = z.object({ grantId: z.string().min(1) });
