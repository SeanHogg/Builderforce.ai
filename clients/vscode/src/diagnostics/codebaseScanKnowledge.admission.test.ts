import { afterEach, describe, expect, it, vi } from "vitest";

const host = vi.hoisted(() => ({ backgroundPlan: vi.fn() }));

vi.mock("vscode", () => ({
  l10n: { t: (m: string, ...args: unknown[]) => m.replace(/\{(\d+)\}/g, (_x, i: string) => String(args[Number(i)])) },
}));
vi.mock("../knowledge/knowledgeRoots", () => ({ rootForPath: () => ({ rootId: "root-id", folderPath: "/ws" }) }));
vi.mock("../knowledge/knowledgeService", () => ({
  reviewRoot: () => ({ backgroundPlan: host.backgroundPlan }),
  workspaceFolders: () => [{ path: "/ws" }],
}));
vi.mock("../knowledge/folderKnowledge", () => ({ folderKnowledge: () => ({ persistence: { getMeta: () => undefined, setMeta: () => undefined } }) }));
vi.mock("@builderforce/agent-tools/node-knowledge-store", () => ({ sqliteFactStore: () => ({ readManifest: async () => ({ files: new Map() }) }) }));

import { resetHostHeapBudget, setHostHeapBudget, useHostHeapReader } from "../knowledge/hostHeapBudget";
import { HostMemoryLow } from "../knowledge/hostMemoryLow";
import { loadScanKnowledge } from "./codebaseScanKnowledge";

const MB = 1048576;

afterEach(() => { resetHostHeapBudget(); host.backgroundPlan.mockReset(); });

describe("the startup scan under the host heap gate", () => {
  it("regression: a refused admission throws HostMemoryLow and never walks the tree", async () => {
    useHostHeapReader(() => 300 * MB);
    setHostHeapBudget(200 * MB);
    await expect(loadScanKnowledge({} as never, "/ws")).rejects.toBeInstanceOf(HostMemoryLow);
    expect(host.backgroundPlan).not.toHaveBeenCalled();
  });

  it("regression: a transient over-budget reading that a GC clears within the resample does not fail the scan", async () => {
    const readings = [300 * MB, 100 * MB];
    useHostHeapReader(() => readings.shift() ?? 100 * MB);
    setHostHeapBudget(200 * MB);
    host.backgroundPlan.mockResolvedValue({ files: [] });
    await expect(loadScanKnowledge({} as never, "/ws")).resolves.toBeDefined();
    expect(host.backgroundPlan).toHaveBeenCalledTimes(1);
  });

  it("an admitted scan plans once", async () => {
    useHostHeapReader(() => 100 * MB);
    setHostHeapBudget(200 * MB);
    host.backgroundPlan.mockResolvedValue({ files: [] });
    await loadScanKnowledge({} as never, "/ws");
    expect(host.backgroundPlan).toHaveBeenCalledTimes(1);
  });
});
