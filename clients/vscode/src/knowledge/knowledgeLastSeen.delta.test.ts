/**
 * knowledgeLastSeen.delta.test.ts — AE-G077 Phase 4: the last-seen file is written by DELTA (only what moved), reads exactly as a
 * full rewrite would, and a file an older build wrote (a whole record, no delta log) still reads.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { appendFile, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { KnowledgeGraph } from "@seanhogg/builderforce-memory/knowledge";
import { readLastSeen, writeLastSeen, type LastSeenRecord, type LastSeenWriteReport } from "./knowledgeLastSeen";
import { COMPACT_AFTER_LINES, deltaBetween, deltaFileFor, idsOf, overlayDeltas, sha1, stateOf } from "./lastSeenDelta";

const node = (i: number, label = `f${i}.ts`) => ({ ref: `src:r::f${i}.ts`, kind: "file", label, pack: "code", importance: 1, origin: "extracted", sourceHash: `h${i}` });
const edge = (i: number, j: number) => ({ from: `src:r::f${i}.ts`, to: `src:r::f${j}.ts`, kind: "references", origin: "extracted" });
const graphOf = (nodes: unknown[], edges: unknown[], extra: Record<string, unknown> = {}): KnowledgeGraph => ({
  scope: { rootId: "r", packs: ["code"], digest: `d${nodes.length}` }, nodes, edges, findings: [],
  stats: { sources: nodes.length, nodes: nodes.length, edges: edges.length, stale: 0, truncated: false },
  outline: { files: nodes.map((n) => (n as { ref: string }).ref), links: [] },
  ...extra,
} as unknown as KnowledgeGraph);
const recordOf = (graph: KnowledgeGraph, rootId = "r"): LastSeenRecord => ({ scopes: [{ rootId, title: rootId, packs: ["code"] }], rootId, graph });

const base = () => recordOf(graphOf(Array.from({ length: 50 }, (_, i) => node(i)), Array.from({ length: 49 }, (_, i) => edge(i, i + 1))));
/** The same record after a small edit: one node changed, one added, one edge gone, the order of the rest kept. */
const edited = (): LastSeenRecord => {
  const r = base();
  const nodes = [...(r.graph.nodes as unknown[])];
  nodes[3] = node(3, "renamed.ts");
  nodes.push(node(50));
  return recordOf(graphOf(nodes, (r.graph.edges as unknown[]).slice(1)));
};

let dir = "";
beforeEach(async () => { dir = await mkdtemp(join(tmpdir(), "kg-last-seen-delta-")); });
afterEach(async () => { await rm(dir, { recursive: true, force: true }); });

const files = async () => (await readdir(join(dir, "knowledge-last-seen"))).sort();

describe("last-seen by delta (AE-G077)", () => {
  it("regression: a delta write reads exactly as a full rewrite of the same record", async () => {
    const reports: LastSeenWriteReport[] = [];
    await writeLastSeen(dir, "k", base(), (r) => reports.push(r));
    await writeLastSeen(dir, "k", edited(), (r) => reports.push(r));
    expect(reports.map((r) => r.mode)).toEqual(["full", "delta"]);
    expect(reports[1]!.bytes).toBeLessThan(reports[0]!.bytes / 4); // only what moved was written

    const viaDelta = await readLastSeen(dir, "k");
    const fresh = await mkdtemp(join(tmpdir(), "kg-last-seen-full-"));
    try {
      await writeLastSeen(fresh, "k", edited());
      expect(viaDelta).toEqual(await readLastSeen(fresh, "k"));
      expect(viaDelta).toEqual(edited());
    } finally {
      await rm(fresh, { recursive: true, force: true });
    }
  });

  it("regression: a file written by an older build (a whole record, no delta log) still reads", async () => {
    await writeLastSeen(dir, "k", base());
    const [file] = (await files()).filter((f) => f.endsWith(".json") && !f.endsWith(".delta.json"));
    await writeFile(join(dir, "knowledge-last-seen", file!), JSON.stringify(edited()), "utf8");
    expect(await readLastSeen(dir, "k")).toEqual(edited());
  });

  it("several deltas in a row (grow, shrink, reorder, change scalars) read as the last record written", async () => {
    const steps: LastSeenRecord[] = [base()];
    const g = (i: number) => graphOf(Array.from({ length: i }, (_, n) => node(n)), Array.from({ length: Math.max(0, i - 1) }, (_, n) => edge(n, n + 1)));
    steps.push(recordOf(g(60)), recordOf(g(20)));
    const reordered = recordOf(g(20));
    (reordered.graph.nodes as unknown[]).reverse();
    steps.push(reordered, recordOf(graphOf((reordered.graph.nodes as unknown[]).slice(5), [], { extra: { a: 1 } }), "other-root"));
    for (const step of steps) {
      await writeLastSeen(dir, "k", step);
      expect(await readLastSeen(dir, "k")).toEqual(step);
    }
  });

  it("an unchanged record appends nothing", async () => {
    await writeLastSeen(dir, "k", base());
    let seen: LastSeenWriteReport | undefined;
    await writeLastSeen(dir, "k", base(), (r) => { seen = r; });
    expect(seen).toMatchObject({ outcome: "written", mode: "delta", bytes: 0 });
    expect(await files()).toHaveLength(1);
  });

  it("deltas are folded into a fresh base after COMPACT_AFTER_LINES writes (the log goes, the record is the same)", async () => {
    let last = base();
    for (let i = 0; i < COMPACT_AFTER_LINES + 2; i++) {
      last = recordOf(graphOf([...(base().graph.nodes as unknown[]), node(100 + i)], []));
      await writeLastSeen(dir, "k", last);
    }
    expect(await readLastSeen(dir, "k")).toEqual(last);
    const log = deltaFileFor(join(dir, "knowledge-last-seen", (await files()).find((f) => f.endsWith(".json"))!));
    const lines = (await readFile(log, "utf8").catch(() => "")).split("\n").filter(Boolean);
    expect(lines.length).toBeLessThan(COMPACT_AFTER_LINES);
  });

  it("a torn last line of the log is ignored: the reader returns the state before it", async () => {
    await writeLastSeen(dir, "k", base());
    await writeLastSeen(dir, "k", edited());
    const logFile = (await files()).find((f) => f.endsWith(".delta.jsonl"))!;
    await appendFile(join(dir, "knowledge-last-seen", logFile), "{ torn", "utf8");
    expect(await readLastSeen(dir, "k")).toEqual(edited());
  });

  it("a second thread's first write primes from the file (a plain base) and writes a delta, not the whole record", async () => {
    await writeLastSeen(dir, "k", base());
    // A new process has no in-memory state (a fresh module instance): it reads the base to know what the file holds.
    vi.resetModules();
    const { writeLastSeen: freshWrite } = await import("./knowledgeLastSeen");
    let seen: LastSeenWriteReport | undefined;
    await freshWrite(dir, "k", edited(), (r) => { seen = r; });
    expect(seen?.mode).toBe("delta");
  });
});

describe("lastSeenDelta", () => {
  it("idsOf gives repeated items distinct ids and equal items equal ids", () => {
    const ids = idsOf([{ a: 1 }, { a: 1 }, { a: 2 }]);
    expect(new Set(ids).size).toBe(3);
    expect(idsOf([{ a: 1 }])[0]).toBe(ids[0]);
  });

  it("deltaBetween is undefined when nothing moved, and names only what did", () => {
    const record = base();
    const state = stateOf(record, "sha", 1000);
    expect(deltaBetween(state, record)).toBeUndefined();
    const next = deltaBetween(state, edited())!;
    const line = JSON.parse(next.line) as { arrays: Record<string, { remove: string[]; add: unknown[] }> };
    expect(line.arrays.nodes!.add).toHaveLength(2); // the renamed node and the new one
    expect(line.arrays.nodes!.remove).toHaveLength(1);
    expect(line.arrays.edges!.remove).toHaveLength(1);
    expect(line.arrays.edges!.add).toHaveLength(0);
  });

  it("overlayDeltas ignores lines of another base and returns the base as is without a log", () => {
    const record = base();
    const text = JSON.stringify(record);
    expect(overlayDeltas(record, text, undefined)).toBe(record);
    const state = stateOf(record, sha1(text), text.length);
    const line = deltaBetween(state, edited())!.line;
    expect(overlayDeltas(JSON.parse(text) as LastSeenRecord, text, line)).toEqual(edited());
    expect(overlayDeltas(JSON.parse(text) as LastSeenRecord, `${text} `, line)).toEqual(record);
  });
});
