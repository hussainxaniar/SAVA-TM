import { describe, expect, it } from "vitest";
import { filterMembers } from "@/lib/mention-items";

const u = (name: string) => ({ id: name.toLowerCase().replace(/\s+/g, "-"), name, image: null });
const members = [u("Ben Member"), u("Ada Owner"), u("Cy Benson"), u("Reuben Hale")];
const names = (q: string, limit?: number) => filterMembers(members, q, limit).map((m) => m.name);

describe("filterMembers", () => {
  it("lists everyone by name for an empty query, up to the limit", () => {
    expect(names("")).toEqual(["Ada Owner", "Ben Member", "Cy Benson", "Reuben Hale"]);
    expect(names("", 2)).toEqual(["Ada Owner", "Ben Member"]);
  });
  it("puts names with a word starting with the query before names that only contain it", () => {
    expect(names("ben")).toEqual(["Ben Member", "Cy Benson", "Reuben Hale"]);
    expect(names("BEN m")).toEqual(["Ben Member"]);
  });
  it("gives nothing when nobody matches", () => {
    expect(names("zz")).toEqual([]);
  });
});
