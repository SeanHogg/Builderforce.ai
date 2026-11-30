import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  CONTAINER_HEADER_LINES,
  MAX_DEFINITION_LINES,
  MIN_GAP_LINES,
  WINDOW_LINES,
  WINDOW_OVERLAP,
  codeChunks,
  type ChunkDefinition,
  type CodeChunk,
} from "./chunk.js";

interface FixtureCase {
  name: string;
  lineCount: number;
  definitions: ChunkDefinition[];
  chunks: CodeChunk[];
}

const fixture = JSON.parse(readFileSync(new URL("./chunk.fixture.json", import.meta.url), "utf-8")) as { cases: FixtureCase[] };

const fileOf = (lineCount: number): string[] => Array.from({ length: lineCount }, (_, i) => `line ${i + 1}`);
const named = (name: string): FixtureCase => fixture.cases.find((c) => c.name.startsWith(name))!;
const chunksOf = (c: FixtureCase): CodeChunk[] => codeChunks(fileOf(c.lineCount), c.definitions);

describe("codeChunks: the bf-index chunk.rs rules", () => {
  it("uses the native constants", () => {
    expect([MAX_DEFINITION_LINES, CONTAINER_HEADER_LINES, WINDOW_LINES, WINDOW_OVERLAP, MIN_GAP_LINES]).toEqual([150, 25, 60, 10, 6]);
  });

  describe("the shared layout fixture", () => {
    for (const c of fixture.cases) {
      it(c.name, () => {
        expect(chunksOf(c)).toEqual(c.chunks);
      });
    }
  });

  it("drops a window that is only blank lines", () => {
    const lines = fileOf(130).map((line, i) => (i >= 50 && i < 110 ? "" : line));
    const chunks = codeChunks(lines, []);
    expect(chunks.map((c) => [c.startLine, c.endLine])).toEqual([[1, 60], [101, 130]]);
  });

  it("ignores a definition with no span", () => {
    expect(codeChunks(fileOf(10), [{ name: "f", kind: "function" }])).toEqual([{ startLine: 1, endLine: 10, kind: "text" }]);
  });

  it("clamps a span that runs past the end of the file", () => {
    expect(codeChunks(fileOf(10), [{ name: "f", kind: "function", startLine: 4, endLine: 99 }]))
      .toContainEqual({ startLine: 4, endLine: 10, symbol: "f", kind: "function" });
  });
});

describe("regression: the TypeScript chunker follows chunk.rs", () => {
  it("regression: a gap between definitions is a symbol-less `code` chunk, not labelled with a neighbouring symbol", () => {
    const gap = chunksOf(named("a long gap")).find((c) => c.startLine === 4)!;
    expect(gap.symbol).toBeUndefined();
    expect(gap.kind).toBe("code");
  });

  it("regression: a file with no definitions is `text`, not `code`", () => {
    expect(chunksOf(named("a file with no definitions")).every((c) => c.kind === "text" && c.symbol === undefined)).toBe(true);
  });

  it("regression: the members of an oversized container are chunked even when they sit inside its header lines", () => {
    const chunks = chunksOf(named("an oversized container keeps"));
    expect(chunks).toContainEqual({ startLine: 10, endLine: 20, symbol: "m0", kind: "method" });
  });

  it("regression: an oversized container with no members is still covered, as windows after its header", () => {
    const chunks = chunksOf(named("an oversized container with no members"));
    expect(chunks[0]).toEqual({ startLine: 1, endLine: 25, symbol: "Big", kind: "class" });
    expect(chunks.at(-1)!.endLine).toBe(200);
  });

  it("regression: a definition nested in one that fits is not chunked again", () => {
    expect(chunksOf(named("a definition nested")).length).toBe(1);
  });
});
