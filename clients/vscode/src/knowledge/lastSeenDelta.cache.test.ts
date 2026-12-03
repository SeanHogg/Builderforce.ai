import { describe, expect, it } from "vitest";
import type { KnowledgeGraph } from "@seanhogg/builderforce-memory/knowledge";
import { deltaBetween, idsOf, stateOf, type LastSeenShape } from "./lastSeenDelta";

/** An item that counts how many times it is serialised (the hash's input). */
const counted = (n: number, calls: { n: number }) => ({ n, toJSON() { calls.n += 1; return { n }; } });

const recordOf = (items: unknown[]): LastSeenShape => ({
  rootId: "r", scopes: [],
  graph: { scope: { rootId: "r", packs: [], digest: "d" }, nodes: items, edges: [], findings: [], stats: { sources: 0, nodes: items.length, edges: 0, stale: 0 } } as unknown as KnowledgeGraph,
});

describe("idsOf cache", () => {
  it("hashes an object item once, whatever the number of calls", () => {
    const calls = { n: 0 };
    const cache = new WeakMap<object, string>();
    const items = [counted(1, calls), counted(2, calls)];
    const first = idsOf(items, cache);
    expect(idsOf(items, cache)).toEqual(first);
    expect(calls.n).toBe(2);
  });

  it("without a cache every call hashes (the unchanged contract)", () => {
    const calls = { n: 0 };
    const items = [counted(1, calls)];
    idsOf(items);
    idsOf(items);
    expect(calls.n).toBe(2);
  });

  it("a repeated item still gets a `~n` suffix, cached or not", () => {
    const cache = new WeakMap<object, string>();
    const a = { v: 1 };
    const [x, y] = idsOf([a, { v: 1 }], cache);
    expect(y).toBe(`${x}~1`);
  });
});

describe("regression: a write does not re-hash the items it already knows", () => {
  it("the delta of a graph that kept its items hashes only what is new", () => {
    const calls = { n: 0 };
    const kept = [counted(1, calls), counted(2, calls), counted(3, calls)];
    const state = stateOf(recordOf(kept), "sha", 100);
    expect(calls.n).toBe(3); // the base's items, once
    const added = counted(4, calls);
    const out = deltaBetween(state, recordOf([...kept, added]))!;
    // The new item is hashed once and written once into the line; the three kept ones would add three more if they were re-hashed.
    expect(calls.n - 3).toBeLessThanOrEqual(2);
    expect(JSON.parse(out.line).arrays.nodes.add).toHaveLength(1);
    // The next state carries the same cache: a following write of the same items hashes nothing (and writes nothing).
    const settled = calls.n;
    expect(deltaBetween(out.next, recordOf([...kept, added]))).toBeUndefined();
    expect(calls.n).toBe(settled);
  });
});
