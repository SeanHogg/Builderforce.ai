/**
 * factIndex.restoreFailure.test.ts — `regression:` a store whose load dies on page 2 leaves an EMPTY index (never the half the
 * first page gave), so the next sync extracts every file instead of trusting a partial listing.
 */

import { describe, expect, it } from "vitest";
import { extractFileFacts } from "@builderforce/agent-tools/node-file-facts";
import { FactIndex } from "./factIndex";
import type { FactGraphStore } from "./factGraphStore";
import { nodeContentHash } from "./nodeSha256";

const enc = new TextEncoder();
const TEXT = "export const a = 1;\n";

describe("FactIndex.restore", () => {
  it("regression: a store that fails on page 2 leaves an empty index that re-extracts everything", async () => {
    const hash = nodeContentHash(enc.encode(TEXT));
    const facts = await extractFileFacts("src/a.ts", TEXT);
    const store = {
      load: async (paging?: { onPage?: (files: unknown[]) => void }) => {
        paging?.onPage?.([{ path: "src/a.ts", entry: { contentHash: hash, factsHash: "f" }, facts }]); // page 1 lands
        throw new Error("page 2 failed");
      },
      save: async () => undefined,
      settled: async () => undefined,
    } as unknown as FactGraphStore;
    const extracted: string[] = [];
    const index = new FactIndex({ facts: (path) => { extracted.push(path); return extractFileFacts(path, TEXT); }, store });
    await expect(index.restore()).rejects.toThrow("page 2 failed");
    expect(index.current.manifest.size).toBe(0);
    await index.sync([{ path: "src/a.ts", hash }]);
    expect(extracted).toEqual(["src/a.ts"]);
  });
});
