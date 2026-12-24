import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";
import * as nodeGrammars from "./node/index.js";
import { GRAMMAR_BY_EXT, TREE_SITTER_GRAMMAR_VERSION, TREE_SITTER_WASMS_VERSION, WEB_TREE_SITTER_VERSION } from "./grammars.js";

describe("the runtime-neutral grammar table", () => {
  it("regression: TREE_SITTER_GRAMMAR_VERSION names the installed tree-sitter-wasms and web-tree-sitter versions", () => {
    const req = createRequire(import.meta.url);
    const wasms = (req("tree-sitter-wasms/package.json") as { version: string }).version;
    const runtime = (req("web-tree-sitter/package.json") as { version: string }).version;
    expect(TREE_SITTER_WASMS_VERSION).toBe(wasms);
    expect(WEB_TREE_SITTER_VERSION).toBe(runtime);
    expect(TREE_SITTER_GRAMMAR_VERSION).toBe(`tree-sitter-wasms@${wasms}+web-tree-sitter@${runtime}`);
  });

  it("regression: the Node subpath re-exports the ONE table, not a copy", () => {
    expect(nodeGrammars.GRAMMAR_BY_EXT).toBe(GRAMMAR_BY_EXT);
    expect(nodeGrammars.TREE_SITTER_GRAMMAR_VERSION).toBe(TREE_SITTER_GRAMMAR_VERSION);
  });
});
