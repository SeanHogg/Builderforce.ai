import { expect, it, vi } from "vitest";
import { workspaceRepoMap } from "./repoMap.js";

function source(name: string) { return `export function ${name}() { return "é"; }`; }
vi.mock("@builderforce/code/graph", async importOriginal => {
  const graph = await importOriginal<typeof import("@builderforce/code/graph")>();
  return { ...graph, DEFAULT_REPO_MAP_LIMITS: {
    ...graph.DEFAULT_REPO_MAP_LIMITS, maxTotalBytes: Buffer.byteLength(source("f00")) * 2,
  } };
});

it("spends the map budget in listing order even when the first read finishes last", async () => {
  const paths = Array.from({ length: 64 }, (_, i) => `f${String(i).padStart(2, "0")}.ts`);
  async function run(delayFirst: boolean) {
    let reads = 0;
    const repoRead = {
      async listFiles() { return { ok: true, paths }; },
      async readFile(path: string) {
        if (!path.endsWith(".ts")) return { ok: false, path };
        reads++;
        if (delayFirst && path === paths[0]) await Promise.resolve();
        return { ok: true, path, content: source(path.slice(0, -3)) };
      },
      async searchCode() { return { ok: true, matches: [] }; },
    };
    const result = await workspaceRepoMap({ caps: { capabilities: new Set(), repoRead } }, {});
    return { result, reads };
  }
  const ordered = await run(false), delayed = await run(true);
  expect(delayed.result).toEqual(ordered.result);
  expect(ordered.result.partial).toBe(true);
  expect(ordered.result.map).toContain("f00.ts");
  expect(ordered.result.map).toContain("f01.ts");
  expect(ordered.reads).toBeLessThan(paths.length);
});
