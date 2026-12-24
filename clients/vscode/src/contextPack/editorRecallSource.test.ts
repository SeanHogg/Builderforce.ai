import { afterEach, describe, expect, it, vi } from "vitest";
import type { Recall, RecallingIndex } from "@builderforce/agent-tools/knowledge-index";
import { configureHostKnowledgeIndex } from "../knowledge/index/hostKnowledgeIndex";
import { configureLoadedPacks, loadedPackRegistry } from "../knowledge/packs/loadedPackRegistry";
import { leasePack, memoryMemento, packFileOf } from "../knowledge/packs/packFixture.test-util";
import { indexPack } from "../knowledge/packs/packIndexing";
import { editorRecallSource } from "./editorRecallSource";

const RECALL: Recall = {
  tiers: ["exact", "lexical"],
  digest: "d",
  hits: [
    { id: "src:repo::src/billing/invoice.ts", score: 1, tier: "exact", path: "src/billing/invoice.ts", meta: { kind: "file", text: "Invoices are issued on the 1st." } },
    { id: "src:repo::src/billing/stripe.ts", score: 0.5, tier: "lexical", path: "src/billing/stripe.ts", meta: { kind: "file", label: "stripe.ts" } },
    { id: "src:repo::src/net/http.ts", score: 0.01, tier: "lexical", path: "src/net/http.ts", expanded: true, meta: { text: "a neighbour" } },
  ],
};

function indexOf(recall: Recall): RecallingIndex & { asked: Array<{ q: string; k?: number }> } {
  const asked: Array<{ q: string; k?: number }> = [];
  return {
    asked,
    recall: async (q: string, opts?: { k?: number }) => {
      asked.push({ q, ...(opts?.k !== undefined ? { k: opts.k } : {}) });
      return recall;
    },
  } as unknown as RecallingIndex & { asked: Array<{ q: string; k?: number }> };
}

const passThrough = (primary: RecallingIndex | undefined): RecallingIndex => primary ?? indexOf({ tiers: [], digest: "", hits: [] });
const noReport = () => undefined;

describe("editorRecallSource", () => {
  it("reads the workspace index's matched hits as recall lines (card text, else label), never the one-hop neighbours", async () => {
    const index = indexOf(RECALL);
    const source = editorRecallSource(() => "/ws/repo", { report: noReport, index: () => index, withPacks: passThrough });
    const hits = await source.recall({ query: "billing", limit: 8 });
    expect(hits).toEqual([
      { text: "Invoices are issued on the 1st.", source: "src/billing/invoice.ts" },
      { text: "stripe.ts", source: "src/billing/stripe.ts" },
    ]);
    expect(index.asked).toEqual([{ q: "billing", k: 8 }]);
  });

  it("asks the index of the root open WHEN the run asks, merged with the loaded packs", async () => {
    let root = "/ws/a";
    const index = vi.fn((_root: string) => indexOf(RECALL));
    const withPacks = vi.fn(passThrough);
    const source = editorRecallSource(() => root, { report: noReport, index, withPacks });
    root = "/ws/b";
    await source.recall({ query: "billing", limit: 4 });
    expect(index).toHaveBeenCalledWith("/ws/b");
    expect(withPacks).toHaveBeenCalledTimes(1);
  });

  it("with no folder open, the loaded packs alone answer (no workspace index is asked)", async () => {
    const index = vi.fn((_root: string) => indexOf(RECALL));
    const withPacks = vi.fn((primary: RecallingIndex | undefined) => {
      expect(primary).toBeUndefined();
      return indexOf(RECALL);
    });
    const hits = await editorRecallSource(() => "", { report: noReport, index, withPacks }).recall({ query: "billing", limit: 8 });
    expect(index).not.toHaveBeenCalled();
    expect(hits).toHaveLength(2);
  });

  it("an empty query recalls nothing", async () => {
    const index = indexOf(RECALL);
    const hits = await editorRecallSource(() => "/ws", { report: noReport, index: () => index, withPacks: passThrough }).recall({ query: "  ", limit: 8 });
    expect(hits).toEqual([]);
    expect(index.asked).toEqual([]);
  });

  it("regression: a failing index is REPORTED and answers no knowledge (never swallowed, never a run failure)", async () => {
    const report = vi.fn();
    const failing = { recall: () => Promise.reject(new Error("index gone")) } as unknown as RecallingIndex;
    const hits = await editorRecallSource(() => "/ws", { report, index: () => failing, withPacks: passThrough }).recall({ query: "billing", limit: 8 });
    expect(hits).toEqual([]);
    expect(report).toHaveBeenCalledTimes(1);
    expect((report.mock.calls[0]?.[0] as Error).message).toBe("index gone");
  });

  it("regression: the run's Stop gives no knowledge (ported from the retired pre-search knowledge part)", async () => {
    const index = indexOf(RECALL);
    const stop = new AbortController();
    stop.abort();
    const hits = await editorRecallSource(() => "/ws", { report: noReport, index: () => index, withPacks: passThrough })
      .recall({ query: "billing", limit: 8, signal: stop.signal });
    expect(hits).toEqual([]);
    expect(index.asked).toEqual([]);
  });
});

describe("editorRecallSource — a loaded knowledge pack (ported from the retired pre-search knowledge part)", () => {
  const ROOT = "/ws/repo";
  afterEach(() => {
    configureLoadedPacks(memoryMemento());
    configureHostKnowledgeIndex({ workspaceRoots: () => [] });
  });

  it("regression: loaded packs answer with a folder open AND with no folder open", async () => {
    configureHostKnowledgeIndex({ workspaceRoots: () => [ROOT], idle: () => undefined, embedder: async () => undefined, symbolFiles: async () => [] });
    configureLoadedPacks(memoryMemento());
    const pack = await leasePack();
    await indexPack(pack, await packFileOf(pack));
    await loadedPackRegistry().remember(pack.name, { path: "/packs/lease.bfpack", rootId: pack.rootId, title: pack.title, loadedAt: pack.createdAt });
    const emptyWorkspace = () => indexOf({ tiers: [], digest: "", hits: [] });

    for (const root of [ROOT, ""]) {
      const hits = await editorRecallSource(() => root, { report: noReport, index: emptyWorkspace }).recall({ query: "lease termination", limit: 8 });
      expect(hits.some((h) => h.source?.includes("lease.md"))).toBe(true);
      expect(hits.map((h) => h.text).join("\n")).toContain("30 days notice");
    }
    // Registered, but nothing in it answers this: no pack hit.
    expect(await editorRecallSource(() => "", { report: noReport }).recall({ query: "zzqx", limit: 8 })).toEqual([]);
  });
});
