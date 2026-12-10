"use server";

import { headers } from "next/headers";
import { refresh } from "next/cache";
import { appOrigin } from "@/lib/app-origin";
import { approveAuthorization, denyAuthorization, revokeOAuthGrant } from "../services/oauth";
import { action } from "./action";
import { approveAuthorizationSchema, denyAuthorizationSchema, revokeOAuthGrantSchema } from "./oauth.schema";

// Section 19. Next checks the Origin of every server action, which is the CSRF protection of
// the consent form.

/** The issuer, as the endpoints report it: APP_URL, else the address of this request. */
async function origin() {
  const h = await headers();
  return appOrigin(`${h.get("x-forwarded-proto") ?? "http"}://${h.get("host")}`);
}

/** Returns the address to send the browser to. */
export const approveAuthorizationAction = action(approveAuthorizationSchema, async (input, ctx) => ({
  url: await approveAuthorization(ctx, input, await origin()),
}));

export const denyAuthorizationAction = action(denyAuthorizationSchema, async (input) => ({
  url: await denyAuthorization(input.params, await origin()),
}));

export const revokeOAuthGrantAction = action(revokeOAuthGrantSchema, async (input, ctx) => {
  await revokeOAuthGrant(ctx, input);
  refresh();
});
