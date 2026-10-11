import type { UserLite } from "@/server/services/types";

/*
 * Section 18. Who the "@" menu offers for what was typed after the "@": members whose name has a
 * word starting with the query come first, then names that contain it anywhere; each group in
 * alphabetical order. An empty query lists everyone (up to the limit).
 */
export function filterMembers(members: readonly UserLite[], query: string, limit = 8): UserLite[] {
  const q = query.trim().toLowerCase();
  const byName = [...members].sort((a, b) => a.name.localeCompare(b.name));
  if (!q) return byName.slice(0, limit);
  const starts: UserLite[] = [];
  const contains: UserLite[] = [];
  for (const m of byName) {
    const name = m.name.toLowerCase();
    if (name.split(/\s+/).some((w) => w.startsWith(q)) || name.startsWith(q)) starts.push(m);
    else if (name.includes(q)) contains.push(m);
  }
  return [...starts, ...contains].slice(0, limit);
}
