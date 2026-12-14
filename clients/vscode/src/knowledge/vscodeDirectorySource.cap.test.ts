import { describe, expect, it } from "vitest";
import { MAX_LISTED_FILES } from "@builderforce/agent-tools/knowledge";
import { createDirectorySource, type KnowledgeFs } from "./vscodeDirectorySource";

const enc = new TextEncoder();

/** `count` tiny files in one folder: a tree larger than the plan cap without touching a disk. */
function wideTree(count: number): KnowledgeFs {
  const names = Array.from({ length: count }, (_, i) => `f${i}.ts`);
  return {
    readDirectory: async (dir) => (dir === "/ws" ? names.map((n) => [n, "file"] as [string, "file"]) : []),
    stat: async () => ({ mtime: 1, size: 3 }),
    readFile: async () => enc.encode("abc"),
  };
}

async function count(source: ReturnType<typeof createDirectorySource>): Promise<number> {
  let n = 0;
  for await (const _ of source.list()) n += 1;
  return n;
}

describe("the editor's plan walk is capped", () => {
  it("regression: a plan over a tree larger than MAX_LISTED_FILES stops at the cap and reports the listing incomplete (57k-file root: a 202 s plan)", async () => {
    const source = createDirectorySource({ fs: wideTree(MAX_LISTED_FILES + 50), rootPath: "/ws", rootId: "r", title: "ws", yieldEvery: 0 });
    expect(await count(source)).toBe(MAX_LISTED_FILES);
    expect(source.listingReport?.().incomplete).toBe(true);
  }, 60_000);

  it("a tree under the cap lists every file and is complete", async () => {
    const source = createDirectorySource({ fs: wideTree(40), rootPath: "/ws", rootId: "r", title: "ws", yieldEvery: 0 });
    expect(await count(source)).toBe(40);
    expect(source.listingReport?.().incomplete).toBe(false);
  });

  it("an explicit maxListed overrides the default cap", async () => {
    const source = createDirectorySource({ fs: wideTree(40), rootPath: "/ws", rootId: "r", title: "ws", yieldEvery: 0, maxListed: 7 });
    expect(await count(source)).toBe(7);
  });
});
