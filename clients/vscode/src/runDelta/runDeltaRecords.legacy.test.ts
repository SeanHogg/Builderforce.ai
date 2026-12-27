import { describe, expect, it, vi } from "vitest";

// Same harness stubs as `runDeltaHistory.test.ts`: `runDeltaRecords` reaches `vscode` through the Git extension.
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
import { settleInterruptedDeltas } from "./analyzers/l3Recovery";
import { readRunDeltas, storeRunDelta } from "./runDeltaRecords";

const ROOT = "/work/repo";

async function storeLegacy(runId: string, delta: unknown) {
  const s = createMemoryLocalFirstStore();
  await storeRunDelta(s, { deviceId: "dev", at: "2026-01-01T00:00:00Z" }, {
    value: { runId, repository: `local:${ROOT}`, changeSetId: `changeset:${runId}:k`, chatId: 1, mode: "autonomous", delta: delta as RunDelta, computedMs: 5 },
    local: { kind: "local", runId, chatId: 1, root: ROOT, repo: ROOT },
  });
  return s;
}

describe("a stored delta written by an older build", () => {
  it("regression: readRunDeltas returns the card of a row without `dimensions` / `measuredBy` instead of throwing", async () => {
    const s = await storeLegacy("legacy-run", { runId: "legacy-run", digest: "x" });
    const cards = await readRunDeltas(s, { runId: "legacy-run" });
    expect(cards).toHaveLength(1);
    expect(cards[0]!.delta.digest).toBe("x");
    expect(cards[0]!.delta.dimensions).toEqual([]);
    expect(cards[0]!.delta.blocking).toEqual([]);
  });

  it("regression: a legacy card still passes the webview's `Array.isArray(delta.dimensions)` check, so it is not dropped", async () => {
    const s = await storeLegacy("legacy-run", { runId: "legacy-run", digest: "x" });
    const [card] = await readRunDeltas(s, { runId: "legacy-run" });
    expect(Array.isArray(card!.delta.dimensions)).toBe(true);
  });

  it("regression: a legacy dimension is read with `measuredBy`, `reasons` and `findings` arrays", async () => {
    const s = await storeLegacy("legacy-run", { runId: "legacy-run", dimensions: [{ id: "quality" }], digest: "x" });
    const [card] = await readRunDeltas(s, { runId: "legacy-run" });
    expect(card!.delta.dimensions[0]).toMatchObject({ id: "quality", measuredBy: [], reasons: [], findings: [] });
  });

  it("regression: the restart sweep tolerates that row through the engine, with no read-side normaliser", async () => {
    const s = await storeLegacy("legacy-run", { runId: "legacy-run", dimensions: [{ id: "quality" }], digest: "x" });
    const errors: unknown[] = [];
    const settled = await settleInterruptedDeltas(s, { post: () => undefined, onError: (e) => errors.push(e) });
    expect(errors).toEqual([]);
    expect(settled).toBe(0);
  });
});
