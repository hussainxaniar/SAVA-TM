import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { ConsentCard } from "@/components/oauth/consent-card";
import { appOrigin } from "@/lib/app-origin";
import { getOptionalSessionUser } from "@/server/auth";
import { AppError } from "@/server/errors";
import { checkAuthorization, type AuthorizationParams, type CheckedAuthorization } from "@/server/services/oauth";
import { listMySpaces } from "@/server/services/spaces";

// Section 19.4. The consent page a chat app sends the person to. Signed out, they sign in and
// come back; a request that does not check out is explained here and never redirected.

const QUERY = {
  responseType: "response_type",
  clientId: "client_id",
  redirectUri: "redirect_uri",
  state: "state",
  codeChallenge: "code_challenge",
  codeChallengeMethod: "code_challenge_method",
  resource: "resource",
} as const;

export default async function AuthorizePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const query = await searchParams;
  const params: AuthorizationParams = {};
  const kept = new URLSearchParams();
  for (const [key, name] of Object.entries(QUERY) as [keyof AuthorizationParams, string][]) {
    const value = query[name];
    if (typeof value !== "string") continue;
    params[key] = value;
    kept.set(name, value);
  }

  const user = await getOptionalSessionUser();
  if (!user) redirect(`/sign-in?next=${encodeURIComponent(`/oauth/authorize?${kept}`)}`);

  const h = await headers();
  const origin = appOrigin(`${h.get("x-forwarded-proto") ?? "http"}://${h.get("host")}`);
  let request: CheckedAuthorization | null = null;
  let problem: string | null = null;
  try {
    request = await checkAuthorization(params, origin);
  } catch (e) {
    if (!(e instanceof AppError)) throw e;
    problem = e.message;
  }
  const spaces = await listMySpaces({ userId: user.id });

  return (
    <main className="flex min-h-dvh items-center justify-center p-4">
      <ConsentCard
        params={params}
        appName={request?.clientName ?? null}
        appHost={request?.redirectHost ?? null}
        problem={problem}
        spaces={spaces.map(({ id, name }) => ({ id, name }))}
        signedInAs={user.email}
      />
    </main>
  );
}
