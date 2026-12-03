/**
 * factIndex.partialResolve.test.ts — AE-G077 Phase 4: a listing change re-resolves only the files it can move.
 *
 * `resolveFileFacts` is spied (through the agent-tools module the index imports), so the test sees EXACTLY which files the
 * index re-resolved. The index must still equal a scratch build of the same listing (the parity oracle of `factIndex.oracle.test.ts`).
 */

import { beforeEach, describe, expect, it, vi } from "vitest";

const seen = vi.hoisted(() => ({ paths: [] as string[] }));
vi.mock("@builderforce/agent-tools/knowledge", async (importOriginal) => {
  const real = await importOriginal<typeof import("@builderforce/agent-tools/knowledge")>();
  return { ...real, resolveFileFacts: (...args: Parameters<typeof real.resolveFileFacts>) => { seen.paths.push(args[0]); return real.resolveFileFacts(...args); } };
});

import { extractFileFacts } from "@builderforce/agent-tools/node-file-facts";
import { FactIndex } from "./factIndex";
import { nodeContentHash } from "./nodeSha256";

const enc = new TextEncoder();
const FILES: Record<string, string> = {
  "a.ts": "import { x } from './x';\nexport const a = x;\n",
  "b.ts": "import { y } from './y';\nexport const b = y;\n",
  "c.ts": "import { a } from './a';\nexport const c = a;\n",
  "d.ts": "export const d = 1;\n",
};

function tree(initial: Record<string, string>) {
  const disk = new Map(Object.entries(initial));
  const index = new FactIndex({ facts: (path) => extractFileFacts(path, disk.get(path) ?? "") });
  const listing = () => [...disk].map(([path, text]) => ({ path, hash: nodeContentHash(enc.encode(text)) }));
  return { disk, index, listing };
}

const resolvedImport = (index: FactIndex, file: string, specifier: string): string | undefined => {
  const facts = index.current.objects.get(index.current.manifest.get(file)!.factsHash)!;
  return facts.imports.find((i) => i.specifier === specifier)?.resolved;
};

beforeEach(() => { seen.paths.length = 0; });

describe("FactIndex — partial re-resolution on a listing change (AE-G077)", () => {
  it("regression: adding a path re-resolves only the importers whose unresolved specifier it satisfies", async () => {
    const t = tree(FILES);
    await t.index.sync(t.listing());
    expect(resolvedImport(t.index, "a.ts", "./x")).toBeUndefined();
    seen.paths.length = 0;

    t.disk.set("x.ts", "export const x = 1;\n");
    await t.index.sync(t.listing());

    // x.ts is new (extracted + resolved); a.ts imports './x' and now resolves; b.ts (./y, still absent), c.ts and d.ts are NOT re-resolved.
    expect([...new Set(seen.paths)].sort()).toEqual(["a.ts", "x.ts"]);
    expect(resolvedImport(t.index, "a.ts", "./x")).toBe("x.ts");
  });

  it("regression: removing a path re-resolves the importers of it, and no other file", async () => {
    const t = tree({ ...FILES, "x.ts": "export const x = 1;\n" });
    await t.index.sync(t.listing());
    expect(resolvedImport(t.index, "c.ts", "./a")).toBe("a.ts");
    seen.paths.length = 0;

    t.disk.delete("a.ts");
    await t.index.update([{ path: "a.ts", hash: "" }]);

    expect([...new Set(seen.paths)]).toEqual(["c.ts"]);
    expect(resolvedImport(t.index, "c.ts", "./a")).toBeUndefined();
  });

  it("regression: a partial re-resolution leaves the index equal to a scratch build of the same listing", async () => {
    const t = tree(FILES);
    await t.index.sync(t.listing());
    t.disk.set("x.ts", "export const x = 1;\n");
    t.disk.set("y.ts", "export const y = 2;\n");
    await t.index.sync(t.listing());
    t.disk.delete("a.ts");
    await t.index.sync(t.listing());

    const scratch = tree(Object.fromEntries(t.disk));
    await scratch.index.sync(scratch.listing());
    const hashes = (i: FactIndex) => [...i.current.manifest].map(([p, e]) => `${p}=${e.factsHash}`).sort();
    expect(hashes(t.index)).toEqual(hashes(scratch.index));
  });

  it("an added file that shadows an import's current target (a.ts beside a/index.ts) moves that importer", async () => {
    const t = tree({ "main.ts": "import { v } from './a';\nexport const m = v;\n", "a/index.ts": "export const v = 1;\n" });
    await t.index.sync(t.listing());
    expect(resolvedImport(t.index, "main.ts", "./a")).toBe("a/index.ts");

    t.disk.set("a.ts", "export const v = 2;\n");
    await t.index.sync(t.listing());
    expect(resolvedImport(t.index, "main.ts", "./a")).toBe("a.ts");
  });
});
