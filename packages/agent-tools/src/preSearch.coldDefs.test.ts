import { expect, it } from "vitest";
import { definitionsInSearchHits, preSearch } from "./preSearch.js";

it("regression: a cold index classifies only exact declarations from existing search hits and keeps call sites as references", async () => {
  const hits = { ok: true, matches: [
    { path: "calls.ts", line: 12, text: "resolveThing();" },
    { path: "defs.ts", line: 7, text: "export function resolveThing() {}" },
    { path: "unrelated.ts", line: 4, text: "export function resolveThingElse() {}" },
    { path: "comment.ts", line: 8, text: "// function resolveThing() {}" },
  ] };
  expect(definitionsInSearchHits("resolveThing", hits)).toEqual([
    { path: "defs.ts", line: 7, name: "resolveThing", kind: "function", exported: true },
  ]);
  let searches = 0;
  const result = await preSearch("why does resolveThing fail?", {
    searchText: async () => { searches++; return hits; },
    findSymbol: async () => ({ ok: true, matches: [] }),
  });
  expect(searches).toBe(1);
  expect(result.definitions).toHaveLength(1);
  expect(result.references.map(hit => hit.path)).toContain("calls.ts");
  expect(result.references.map(hit => hit.path)).not.toContain("defs.ts");
});
