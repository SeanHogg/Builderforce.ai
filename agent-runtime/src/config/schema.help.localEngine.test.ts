import { describe, expect, it } from "vitest";
import { FIELD_HELP } from "./schema.help.js";

describe("memorySearch.local help", () => {
  it("regression: names the bfi engine, not the removed node-llama-cpp engine", () => {
    const help = FIELD_HELP["agents.defaults.memorySearch.local.modelPath"] ?? "";
    expect(help).toContain("bfi");
    expect(help).not.toContain("node-llama-cpp");
  });
});
