import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { extractSymbols, type CodeSymbol } from "@builderforce/code/parse";
import { selectIndexedFilesUnder, WorkspaceSymbolIndex, type SymbolExtractor } from "./node-symbols.js";

const sym = (name: string): CodeSymbol[] => [{ name, kind: "function", line: 1, exported: true }];

describe("selectIndexedFilesUnder (the one scope selection)", () => {
  const files = new Map<string, { symbols: CodeSymbol[] }>([
    ["api/src/git.ts", { symbols: sym("git") }],
    ["apix/x.ts", { symbols: sym("x") }],
    ["api/b.ts", { symbols: sym("b") }],
    ["web/c.ts", { symbols: sym("c") }],
  ]);

  it("selects every entry for no scope, an empty scope, the root and `./`", () => {
    const all = ["api/src/git.ts", "apix/x.ts", "api/b.ts", "web/c.ts"];
    for (const scope of [undefined, "", "/", "./"]) {
      expect(selectIndexedFilesUnder(files, scope).map((f) => f.path)).toEqual(all);
    }
  });

  it("keeps the scope dir and everything beneath it, never a sibling sharing its prefix", () => {
    expect(selectIndexedFilesUnder(files, "api").map((f) => f.path)).toEqual(["api/src/git.ts", "api/b.ts"]);
  });

  it("normalizes the scope (leading `./`, slashes, backslashes) before matching", () => {
    for (const scope of ["./api/src/", "/api/src", "api\\src"]) {
      expect(selectIndexedFilesUnder(files, scope).map((f) => f.path)).toEqual(["api/src/git.ts"]);
    }
  });

  it("returns the held symbols as-is, in map order, and [] for a scope with nothing under it", () => {
    const [first] = selectIndexedFilesUnder(files, "web");
    expect(first).toEqual({ path: "web/c.ts", symbols: files.get("web/c.ts")!.symbols });
    expect(first!.symbols).toBe(files.get("web/c.ts")!.symbols);
    expect(selectIndexedFilesUnder(files, "missing")).toEqual([]);
    expect(selectIndexedFilesUnder(new Map(), "api")).toEqual([]);
  });
});

describe("filesUnder vs indexedFilesUnder share one selection, differ only in readiness", () => {
  let root: string;
  let parses: string[];
  /** Every index a test builds; teardown drains their snapshot writes before removing `root`. */
  let indexes: WorkspaceSymbolIndex[];
  const fixtureIndex = (options: ConstructorParameters<typeof WorkspaceSymbolIndex>[1]): WorkspaceSymbolIndex => {
    const index = new WorkspaceSymbolIndex(root, options);
    indexes.push(index);
    return index;
  };
  const countingExtractor = (): SymbolExtractor => ({
    id: "counting",
    extract: (rel, content) => {
      parses.push(rel);
      return extractSymbols(rel, content);
    },
  });

  beforeEach(async () => {
    parses = [];
    indexes = [];
    root = await mkdtemp(join(tmpdir(), "bf-symbols-select-"));
    await mkdir(join(root, "api", "src"), { recursive: true });
    await mkdir(join(root, "apix"), { recursive: true });
    await writeFile(join(root, "api", "src", "git.ts"), "export function gitAlpha() {}\n");
    await writeFile(join(root, "apix", "x.ts"), "export function sibling() {}\n");
  });

  afterEach(async () => {
    // A filesUnder() rebuild schedules a snapshot write; removing `root` while it is in flight races it
    // (ENOTEMPTY). Drain every fixture index's saves first — even when the test failed mid-way.
    await Promise.allSettled(indexes.map((index) => index.savesSettled()));
    await rm(root, { recursive: true, force: true });
  });

  it("regression: a cold scoped indexedFilesUnder answers [] without parsing, while filesUnder builds and applies the same scope", async () => {
    const index = fixtureIndex({ extractor: countingExtractor() });
    expect(await index.indexedFilesUnder("api")).toEqual([]);
    expect(parses).toEqual([]);
    expect((await index.filesUnder("api")).map((f) => f.path)).toEqual(["api/src/git.ts"]);
    expect(parses.sort()).toEqual(["api/src/git.ts", "apix/x.ts"]);
    expect((await index.indexedFilesUnder("api")).map((f) => f.path)).toEqual(["api/src/git.ts"]);
  });

  it("regression: indexedFilesUnder serves the persisted snapshot only (no walk, no parse), filesUnder picks up the new file", async () => {
    const cachePath = join(root, ".builderforce", "symbols.json");
    const first = fixtureIndex({ cachePath, extractor: countingExtractor() });
    await first.filesUnder();
    await first.savesSettled();

    await writeFile(join(root, "api", "src", "fresh.ts"), "export function freshOne() {}\n");
    parses = [];
    const second = fixtureIndex({ cachePath, extractor: countingExtractor() });

    const snapshotOnly = await second.indexedFilesUnder("api");
    expect(snapshotOnly.map((f) => f.path)).toEqual(["api/src/git.ts"]);
    expect(snapshotOnly[0]!.symbols.map((s) => s.name)).toEqual(["gitAlpha"]);
    expect(parses).toEqual([]);

    expect((await second.filesUnder("api")).map((f) => f.path).sort()).toEqual(["api/src/fresh.ts", "api/src/git.ts"]);
    expect(parses).toEqual(["api/src/fresh.ts"]);
  });
});
