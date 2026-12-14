import { expect, it, vi } from "vitest";
import type { KnowledgeGraph } from "@seanhogg/builderforce-memory/knowledge";
import { scanGraphBuild } from "./scanGraphBuild";

it("regression: the report reuses the graph its scan just indexed, including findings and coverage", async () => {
  const indexed = { nodes: [], findings: [{ kind: "security-risk" }] } as unknown as KnowledgeGraph;
  const build = vi.fn(async () => indexed);
  const read = scanGraphBuild(build);
  const request = { rootId: "r", folderPath: "/ws" };
  expect(await read(request)).toBe(indexed);
  expect(await read({ ...request, nearDuplicates: [] })).toBe(indexed);
  expect(build).toHaveBeenCalledTimes(1);
  await read({ ...request, nearDuplicates: [{} as never] });
  await read({ ...request, focus: ["src:a"] });
  await read({ ...request, rootId: "other" });
  await scanGraphBuild(build)(request);
  expect(build).toHaveBeenCalledTimes(5);
});
