import { expect, it } from "vitest";
import { relevantTools } from "../../src/policy/tools/toolRanker.js";

it("reuses only current schema text and ranks just the tools granted this turn", () => {
  const tool = { function: { name: "alpha", description: "bravo" } };
  expect(relevantTools([tool], "bravo")).toEqual([tool]);
  expect(relevantTools([], "bravo")).toEqual([]);
  tool.function.description = "charlie";
  expect(relevantTools([tool], "bravo")).toEqual([]);
  expect(relevantTools([tool], "charlie")).toEqual([tool]);
  tool.function.name = "delta";
  expect(relevantTools([tool], "alpha")).toEqual([]);
  expect(relevantTools([tool], "delta")).toEqual([tool]);
});
