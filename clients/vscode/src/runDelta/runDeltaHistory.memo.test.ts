/** The history read derives each record version's summary once (its standards ledger included), never a stale one. */
import { describe, expect, it, vi } from "vitest";

// The same harness stubs as `runDeltaHistory.test.ts`: `runDeltaRecords` reaches the editor's Git extension.
vi.mock("vscode", () => ({ workspace: { workspaceFolders: [] }, l10n: { t: (m: string) => m } }));
vi.mock("../git/gitChanges", () => ({
  refreshPendingChanges: () => undefined,
  detectPendingChanges: async () => ({ total: 0, repos: [] }),
}));
vi.mock("./folderWorkingSet", () => ({
  listWorkingSet: async () => [],
  workingSetStatus: async () => "clean",
}));

import { createMemoryLocalFirstStore } from "@builderforce/local-first";
import type { RunDelta } from "@builderforce/agent-tools/run-delta";
import { readRunDeltaHistory } from "./runDeltaHistory";
import { storeRunDelta, syncedRepository } from "./runDeltaRecords";

const ROOT = "/work/memo-repo";

function delta(runId: string, headline: RunDelta["headline"], digest: string): RunDelta {
  return {
    runId, headline, digest, blocking: [],
    summary: { verdict: headline, clauses: [], unchanged: [], notMeasured: [] },
    blastRadius: { score: 1, band: "low", formula: "v1", reasons: [] },
    impact: { changedFiles: [] },
    dimensions: [{ id: "security", verdict: headline, reasons: [], metrics: [], measuredBy: [], findings: [] }],
  } as unknown as RunDelta;
}

async function storeWith(runs: Array<{ runId: string; at: string; headline: RunDelta["headline"]; digest: string }>) {
  const s = createMemoryLocalFirstStore();
  const repository = syncedRepository(ROOT);
  for (const r of runs) {
    await storeRunDelta(s, { deviceId: "dev", at: r.at }, {
      value: { runId: r.runId, repository, changeSetId: `changeset:${r.runId}:k`, chatId: 1, mode: "autonomous", delta: delta(r.runId, r.headline, r.digest), computedMs: 5 },
      local: { kind: "local", runId: r.runId, chatId: 1, root: ROOT, repo: ROOT },
    });
  }
  return s;
}

describe("run delta history memo", () => {
  it("regression: a repeated read serves the summaries already derived, ledger included", async () => {
    const s = await storeWith([
      { runId: "m1", at: "2026-12-01T00:00:00Z", headline: "same", digest: "d-m1" },
      { runId: "m2", at: "2026-12-02T00:00:00Z", headline: "better", digest: "d-m2" },
    ]);
    const first = await readRunDeltaHistory(s, { repo: ROOT });
    const again = await readRunDeltaHistory(s, { repo: ROOT });
    expect(again.map((r) => r.runId)).toEqual(["m2", "m1"]);
    expect(again[0]).toBe(first[0]);
    expect(again[1]).toBe(first[1]);
    expect(first[0]!.standards?.length).toBeGreaterThan(0);
  });

  it("regression: the same record id holding other content is summarized afresh, never served a stale summary", async () => {
    const before = await readRunDeltaHistory(await storeWith([{ runId: "m3", at: "2026-12-03T00:00:00Z", headline: "same", digest: "d-m3" }]), { repo: ROOT });
    const after = await readRunDeltaHistory(await storeWith([{ runId: "m3", at: "2026-12-03T00:00:00Z", headline: "worse", digest: "d-m3-v2" }]), { repo: ROOT });
    expect(before[0]!.headline).toBe("same");
    expect(after[0]!.headline).toBe("worse");
    expect(after[0]).not.toBe(before[0]);
  });

  it("summarizes only the rows it returns, newest first", async () => {
    const s = await storeWith([
      { runId: "m4", at: "2026-12-04T00:00:00Z", headline: "same", digest: "d-m4" },
      { runId: "m5", at: "2026-12-05T00:00:00Z", headline: "same", digest: "d-m5" },
    ]);
    expect((await readRunDeltaHistory(s, { repo: ROOT, limit: 1 })).map((r) => r.runId)).toEqual(["m5"]);
  });
});
