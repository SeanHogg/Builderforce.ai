import { describe, expect, it } from "vitest";
import * as nodeGrammars from "./node/index.js";
import { installedPackageVersion } from "./node/testing/installedPackageVersion.js";
import {
  DEFAULT_GRAMMAR_SOURCE, GRAMMAR_BY_EXT, grammarSourceOf, TREE_SITTER_GRAMMAR_SOURCES, TREE_SITTER_GRAMMAR_VERSION, TREE_SITTER_GRAMMAR_WASMS, TREE_SITTER_WASMS_VERSION,
  WEB_TREE_SITTER_VERSION,
} from "./grammars.js";

describe("the runtime-neutral grammar table", () => {
  it("regression: TREE_SITTER_GRAMMAR_VERSION names the installed grammar package, the vendored Rust and Swift grammars and web-tree-sitter", () => {
    const wasms = installedPackageVersion(import.meta.url, "@repomix/tree-sitter-wasms");
    const runtime = installedPackageVersion(import.meta.url, "web-tree-sitter");
    expect(TREE_SITTER_WASMS_VERSION).toBe(wasms);
    expect(WEB_TREE_SITTER_VERSION).toBe(runtime);
    expect(TREE_SITTER_GRAMMAR_VERSION).toBe(`@repomix/tree-sitter-wasms@${wasms}+tree-sitter-rust@0.24.2+tree-sitter-swift@0.7.3+web-tree-sitter@${runtime}`);
  });

  it("every grammar has one source: the shared package unless a row of the source map names another", () => {
    expect(Object.keys(TREE_SITTER_GRAMMAR_SOURCES)).toEqual(["tree-sitter-rust.wasm", "tree-sitter-swift.wasm"]);
    expect(DEFAULT_GRAMMAR_SOURCE).toEqual({ package: "@repomix/tree-sitter-wasms", dir: "out", version: TREE_SITTER_WASMS_VERSION });
    for (const wasm of TREE_SITTER_GRAMMAR_WASMS.filter((w) => !(w in TREE_SITTER_GRAMMAR_SOURCES))) expect(grammarSourceOf(wasm)).toBe(DEFAULT_GRAMMAR_SOURCE);
    expect(grammarSourceOf("tree-sitter-rust.wasm")).toMatchObject({ package: null, dir: "vendor/tree-sitter-rust", version: "0.24.2", owner: "tree-sitter", tag: "v0.24.2" });
    expect(grammarSourceOf("tree-sitter-swift.wasm")).toMatchObject({ package: null, dir: "vendor/tree-sitter-swift", version: "0.7.3", owner: "alex-pinkus", tag: "0.7.3" });
  });

  it("regression: the Node subpath re-exports the ONE table, not a copy", () => {
    expect(nodeGrammars.GRAMMAR_BY_EXT).toBe(GRAMMAR_BY_EXT);
    expect(nodeGrammars.TREE_SITTER_GRAMMAR_VERSION).toBe(TREE_SITTER_GRAMMAR_VERSION);
  });
});
