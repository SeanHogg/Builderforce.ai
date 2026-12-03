/**
 * factGraphPagedLoad.test.ts — AE-G077 Phase 4: a restore reads `fact_object` rows in bounded pages and comes to the SAME graph
 * a whole `loadFactGraph` does; `FactIndex.restore` takes the pages as they land.
 */

import { describe, expect, it } from "vitest";
import { extractFileFacts } from "@builderforce/agent-tools/node-file-facts";
import { factGraphDump, loadFactGraph, memoryFactStore, type FactStorePort } from "@seanhogg/builderforce-memory/knowledge";
import { FactGraphStore } from "./factGraphStore";
import { FactIndex } from "./factIndex";
import { loadFactGraphPaged, RESTORE_PAGE_ROWS, type RestoredFile } from "./factGraphPagedLoad";
import { nodeContentHash } from "./nodeSha256";

const enc = new TextEncoder();
const files = Object.fromEntries(Array.from({ length: 11 }, (_, i) => [`src/f${i}.ts`, `import { v } from './f${(i + 1) % 11}';\nexport const f${i} = v + ${i};\n`]));

/** A store holding `files`, and the size of every `getObjects` call made against it afterwards. */
async function populated(): Promise<{ port: FactStorePort; asked: number[] }> {
  const port = memoryFactStore();
  const index = new FactIndex({ facts: (p) => extractFileFacts(p, files[p] ?? ""), store: new FactGraphStore(port, () => undefined) });
  await index.sync(Object.entries(files).map(([path, text]) => ({ path, hash: nodeContentHash(enc.encode(text)) })));
  await index.flush();
  const asked: number[] = [];
  const counting: FactStorePort = { ...port, getObjects: (hashes) => { asked.push(hashes.length); return port.getObjects(hashes); } };
  return { port: counting, asked };
}

describe("loadFactGraphPaged (AE-G077)", () => {
  it("regression: the page size is respected and the result equals a whole restore", async () => {
    const { port, asked } = await populated();
    const pages: RestoredFile[][] = [];
    const paged = await loadFactGraphPaged(port, { pageRows: 3, onPage: (page) => pages.push([...page]) });

    expect(pages.map((p) => p.length)).toEqual([3, 3, 3, 2]);
    expect(Math.max(...asked)).toBeLessThanOrEqual(3);
    expect(pages.flat().map((f) => f.path)).toEqual(Object.keys(files).sort());
    const whole = await loadFactGraph(port, { verify: "manifest" });
    expect(factGraphDump(paged.graph)).toBe(factGraphDump(whole.graph));
    expect({ epoch: paged.epoch, generation: paged.generation }).toEqual({ epoch: whole.epoch, generation: whole.generation });
  });

  it("an empty store pages nothing and loads an empty graph", async () => {
    const pages: number[] = [];
    const loaded = await loadFactGraphPaged(memoryFactStore(), { onPage: (p) => pages.push(p.length) });
    expect(pages).toEqual([]);
    expect(loaded.graph.manifest.size).toBe(0);
  });

  it("a missing object is the stable corruption error (the store resets and rebuilds)", async () => {
    const { port } = await populated();
    const missing: FactStorePort = { ...port, getObjects: () => new Map() };
    await expect(loadFactGraphPaged(missing, { pageRows: 4 })).rejects.toThrow(/^fact_store_object_missing:/);
  });

  it("a write that lands mid-load retries from the first page and tells the consumer to forget", async () => {
    const { port } = await populated();
    let reads = 0;
    const racing: FactStorePort = { ...port, readVersion: async () => { const v = await port.readVersion(); reads += 1; return reads === 1 ? { ...v, generation: v.generation + 1 } : v; } };
    let retries = 0;
    const loaded = await loadFactGraphPaged(racing, { pageRows: 5, onRetry: () => { retries += 1; } });
    expect(retries).toBe(1);
    expect(loaded.graph.manifest.size).toBe(Object.keys(files).length);
  });

  it("the default page is bounded", () => {
    expect(RESTORE_PAGE_ROWS).toBe(2000);
  });
});

describe("FactIndex.restore over pages (AE-G077)", () => {
  it("regression: a restored index equals the one that wrote the store and re-extracts nothing", async () => {
    const port = memoryFactStore();
    const hashes = Object.entries(files).map(([path, text]) => ({ path, hash: nodeContentHash(enc.encode(text)) }));
    const a = new FactIndex({ facts: (p) => extractFileFacts(p, files[p] ?? ""), store: new FactGraphStore(port, () => undefined) });
    await a.sync(hashes);
    await a.flush();

    const extracted: string[] = [];
    const b = new FactIndex({ facts: (p) => { extracted.push(p); return extractFileFacts(p, files[p] ?? ""); }, store: new FactGraphStore(port, () => undefined) });
    expect(await b.restore()).toBe(true);
    expect(factGraphDump(b.current)).toBe(factGraphDump(a.current));
    await b.sync(hashes);
    expect(extracted).toEqual([]);
    expect([...b.near(["src/f0.ts"], 1)].sort()).toEqual([...a.near(["src/f0.ts"], 1)].sort());
  });
});
