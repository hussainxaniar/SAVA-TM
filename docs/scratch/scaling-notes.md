# Scratch: running more than one instance

Noted 2026-12-30. Not planned: the owner does not expect to scale Sava TM out. Kept in case that changes.

**Already fine:** sessions live in the database (`session` table), so any instance can serve any request.
All instances need the same `AUTH_SECRET`.

**Needs work first:** rate limits are counted in each instance's memory, so N instances allow about N times as many
attempts.

- `src/server/mcp/rate-limit.ts` (MCP and OAuth limits)
- Better Auth's limiter (default storage is memory; see `src/server/auth.ts`)

Move the counters to a shared store (the database or Redis).

This is what came up in one discussion, not a full scaling review.
