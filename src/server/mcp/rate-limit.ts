// Section 15.3. A fixed-window counter per token, in memory: the app runs as one instance
// today. Before running several instances this needs a shared store.

export const RATE_LIMIT = 120;
const WINDOW_MS = 60_000;

const MAX_KEYS = 5_000;

/** A fixed-window limiter with its own, size-capped table of keys. */
function limiter() {
  const windows = new Map<string, { start: number; count: number }>();
  let prunedAt = 0;
  return {
    allow(key: string, limit: number, now: number): boolean {
      const w = windows.get(key);
      if (w && now - w.start < WINDOW_MS) {
        if (w.count >= limit) return false;
        w.count += 1;
        return true;
      }
      if (!w && windows.size >= MAX_KEYS) {
        // Scanning the table is not free, so do it at most once a second when it is full.
        if (now - prunedAt >= 1_000) {
          prunedAt = now;
          for (const [k, v] of windows) if (now - v.start >= WINDOW_MS) windows.delete(k);
        }
        if (windows.size >= MAX_KEYS) return false;
      }
      windows.set(key, { start: now, count: 1 });
      return true;
    },
    clear() {
      windows.clear();
      prunedAt = 0;
    },
  };
}

const mcp = limiter();
// Section 19: the sign-in endpoints are open to anyone, so their keys never share MCP's table.
const oauth = limiter();

/** Counts one request for `key`. Returns false when the window's limit is already used up. */
export function allowRequest(key: string, now = Date.now()): boolean {
  return mcp.allow(key, RATE_LIMIT, now);
}

export function allowOAuthRequest(key: string, limit: number, now = Date.now()): boolean {
  return oauth.allow(key.slice(0, 100), limit, now);
}

/** For tests. */
export function resetRateLimit() {
  mcp.clear();
  oauth.clear();
}
