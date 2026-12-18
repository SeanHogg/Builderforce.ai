import { describe, expect, it } from "vitest";
import { SYMBOL_KINDS } from "@builderforce/code/parse";
import { decodeSymbolSnapshot, encodeSymbolSnapshot, SNAPSHOT_CHUNK, type SymbolFileEntry } from "./node-symbols-snapshot.js";

const ENTRY: SymbolFileEntry = { mtime: 1, size: 20, symbols: [{ name: "total", kind: "function", line: 3, exported: true }] };
const noPause = async (): Promise<void> => undefined;
const isString = (rel: unknown): rel is string => typeof rel === "string";

async function decoded(text: string, trusts = (_id: string | undefined) => true, keep = isString): Promise<Array<[string, SymbolFileEntry]>> {
  const out: Array<[string, SymbolFileEntry]> = [];
  for await (const row of decodeSymbolSnapshot(text, trusts, keep, noPause)) out.push(row);
  return out;
}

describe("the symbol index snapshot", () => {
  it("encodes the unchanged v1 format and decodes it back", async () => {
    const text = await encodeSymbolSnapshot([["src/a.ts", ENTRY]], undefined, noPause);
    expect(text).toBe(`{"v":1,"files":[["src/a.ts",1,20,[["total",${SYMBOL_KINDS.indexOf("function")},3,1]]]]}`);
    expect(await decoded(text)).toEqual([["src/a.ts", ENTRY]]);
  });

  it("stamps a non-default extractor and serves nothing to an extractor that does not trust it", async () => {
    const text = await encodeSymbolSnapshot([["src/a.ts", ENTRY]], "tree-sitter", noPause);
    expect(JSON.parse(text).extractor).toBe("tree-sitter");
    expect(await decoded(text, (id) => id === undefined)).toEqual([]);
  });

  it("drops the paths keep refuses and a snapshot that is not v1", async () => {
    const text = await encodeSymbolSnapshot([["src/a.ts", ENTRY], ["node_modules/x.ts", ENTRY]], undefined, noPause);
    expect((await decoded(text, undefined, (rel): rel is string => rel === "src/a.ts")).map(([rel]) => rel)).toEqual(["src/a.ts"]);
    expect(await decoded('{"v":2,"files":[]}')).toEqual([]);
  });

  it("looks at the time budget every chunk of entries, both ways", async () => {
    let pauses = 0;
    const pause = async (): Promise<void> => { pauses++; };
    const files = Array.from({ length: SNAPSHOT_CHUNK * 2 }, (_, i) => [`f${i}.ts`, ENTRY] as const);
    const text = await encodeSymbolSnapshot(files, undefined, pause);
    expect(pauses).toBe(2);
    pauses = 0;
    for await (const _ of decodeSymbolSnapshot(text, () => true, isString, pause)) { /* drain */ }
    expect(pauses).toBe(2);
  });
});
