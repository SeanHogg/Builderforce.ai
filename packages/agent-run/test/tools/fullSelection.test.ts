import { expect, it } from "vitest";
import { selectToolsForTurn } from "../../src/policy/tools/selectTools.js";

it("skips lexical work once required names fill the menu, retaining pins in call order", () => {
  let reads = 0;
  const tools = ["a", "b", "c", "d", "e"].map(name => ({
    function: { name, get description() { reads++; return "inspect storage"; } },
  }));
  const result = selectToolsForTurn(tools, { limit: 2, required: ["c", "a"], pinned: ["e", "b"], query: "inspect storage" });
  expect(result.tools.map(t => t.function.name)).toEqual(["a", "c", "e", "b"]);
  expect(reads).toBe(0);
});
