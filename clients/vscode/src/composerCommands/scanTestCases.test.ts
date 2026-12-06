import { expect, it, vi } from "vitest";
import type { KnowledgeRoot } from "../knowledge/knowledgeRoots";
const extract = vi.hoisted(() => vi.fn());
vi.mock("../knowledge/review/extractPoolHost", () => ({ extractFactsJob: extract }));
vi.mock("../workspace/workspaceSymbols", () => ({ symbolGrammarOptions: () => ({}) }));
import { scanTestCases } from "./scanTestCases";

it("regression: lists incomplete tests separately from failed extraction and caps displayed evidence", async () => {
  extract.mockResolvedValueOnce({ testFacts: { tests: [
    { name: "done", assertions: 1 }, { name: "disabled", assertions: 1, modifier: "skip" },
    { name: "unasserted", assertions: 0 }, { name: "planned", assertions: 0, modifier: "todo" },
  ] } }).mockRejectedValueOnce(Error("unavailable"));
  const files = ["src/main.ts", "src/main.test.ts", "tests/test_api.py"].map(path => ({ path, hash: path }));
  const result = await scanTestCases({ rootId: "id", rootPath: "/repo" } as KnowledgeRoot, files, 2);
  expect(result).toEqual({ count: 3, unmeasured: 1, details: [
    "src/main.test.ts · disabled · skip", "src/main.test.ts · unasserted · assertions=0",
  ] });
  expect(extract).toHaveBeenCalledTimes(2);
});
