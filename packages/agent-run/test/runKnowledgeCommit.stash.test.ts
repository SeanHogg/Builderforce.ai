/**
 * `stashMap`: a finished run hands its code map and learned facts to the surface's short-term stash.
 */

import * as os from "node:os";
import { describe, expect, it, vi } from "vitest";
import { RunKnowledgeRecorder } from "@builderforce/agent-tools";
import { commitRunKnowledge } from "../src/policy/memory/runKnowledgeCommit.js";

const DECISION = "Refresh the map token from file mtime, not from names alone.";

function ran(calls: Array<[string, Record<string, unknown>]>): RunKnowledgeRecorder {
  const r = new RunKnowledgeRecorder();
  for (const [name, args] of calls) r.record(name, args);
  return r;
}
const reads = (...paths: string[]): Array<[string, Record<string, unknown>]> => paths.map((p) => ["read_file", { path: p }]);

describe("commitRunKnowledge stashMap", () => {
  it("regression: stashMap receives the run's code map and the facts that landed", async () => {
    const complete = vi.fn(async () => JSON.stringify([{ key: "map-token", kind: "decision", content: DECISION }]));
    const remember = vi.fn(async () => true);
    const stashMap = vi.fn(async () => undefined);
    await commitRunKnowledge(
      os.tmpdir(),
      ran([["edit_file", { path: "a.ts" }], ...reads("web/src/b.tsx", "web/src/c.tsx")]),
      { complete, remember, stashMap },
    );
    expect(stashMap).toHaveBeenCalledTimes(1);
    const entry = (stashMap.mock.calls[0] as unknown as [{ key?: string; content?: string; facts: { key: string; content: string }[]; at: string }])[0];
    expect(entry.key).toMatch(/^codemap:/);
    expect(entry.content).toContain("web/src");
    expect(entry.facts).toEqual([expect.objectContaining({ key: "learned:map-token", content: DECISION })]);
    expect(Number.isNaN(Date.parse(entry.at))).toBe(false);
  });

  it("regression: a run that learns nothing (learn: false) still stashes its map", async () => {
    const stashMap = vi.fn(async () => undefined);
    await commitRunKnowledge(
      os.tmpdir(),
      ran(reads("web/src/a.tsx", "web/src/b.tsx", "web/src/c.tsx")),
      { complete: async () => "[]", remember: async () => true, stashMap },
      { learn: false },
    );
    expect(stashMap).toHaveBeenCalledTimes(1);
    expect((stashMap.mock.calls[0] as unknown as [{ facts: unknown[] }])[0].facts).toEqual([]);
  });

  it("regression: an absent port changes nothing", async () => {
    const remember = vi.fn(async () => true);
    await commitRunKnowledge(os.tmpdir(), ran(reads("web/src/a.tsx", "web/src/b.tsx", "web/src/c.tsx")), { complete: async () => "[]", remember });
    expect(remember).toHaveBeenCalledWith("codemap:web/src", expect.stringContaining("- web/src/a.tsx"));
  });

  it("a throwing stashMap never fails the run's memory commit", async () => {
    const stashMap = vi.fn(async () => {
      throw new Error("disk full");
    });
    await expect(
      commitRunKnowledge(os.tmpdir(), ran(reads("web/src/a.tsx", "web/src/b.tsx", "web/src/c.tsx")), { complete: async () => "[]", remember: async () => true, stashMap }),
    ).resolves.toBeUndefined();
    expect(stashMap).toHaveBeenCalledTimes(1);
  });
});
