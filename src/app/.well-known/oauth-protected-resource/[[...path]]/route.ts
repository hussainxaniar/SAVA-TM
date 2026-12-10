import { protectedResourceMetadata } from "@/server/oauth/http";

// Section 19.3. Served at the root and at /api/mcp (RFC 9728).
export const dynamic = "force-dynamic";

export const GET = protectedResourceMetadata;
