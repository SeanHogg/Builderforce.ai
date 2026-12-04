import { beforeEach, describe, expect, it, vi } from "vitest";

const host = vi.hoisted(() => ({
  meta: new Map<string, string>(),
  backgroundPlan: vi.fn(),
  readManifest: vi.fn(),
  derivedRows: vi.fn(),
  readVersion: vi.fn(),
}));

vi.mock("../knowledge/knowledgeRoots", () => ({
  rootForPath: () => ({ rootId: "root-id", folderPath: "/ws" }),
}));
// The heap gate is covered in codebaseScanKnowledge.admission.test.ts; here the host always has the heap.
vi.mock("../knowledge/hostMemoryLow", () => ({ assertHostMemoryResampled: async () => undefined }));
vi.mock("../knowledge/knowledgeService", () => ({
  reviewRoot: () => ({ backgroundPlan: host.backgroundPlan }),
  workspaceFolders: () => [{ path: "/ws" }],
}));
vi.mock("../knowledge/folderKnowledge", () => ({
  folderKnowledge: () => ({
    persistence: {
      getMeta: (key: string) => host.meta.get(key),
      setMeta: (key: string, value: string) => host.meta.set(key, value),
    },
  }),
}));
vi.mock("@builderforce/agent-tools/node-knowledge-store", () => ({
  sqliteFactStore: () => host,
}));

import { loadScanKnowledge } from "./codebaseScanKnowledge";

beforeEach(() => {
  host.meta.clear();
  host.backgroundPlan.mockReset().mockResolvedValue({
    files: [{ path: "src/a.ts", hash: "a" }, { path: "src/b.ts", hash: "b" }],
  });
  host.readManifest.mockReset().mockResolvedValue({
    epoch: "epoch", generation: 2, files: new Map([["src/a.ts", { contentHash: "a" }], ["src/b.ts", { contentHash: "b" }]]),
  });
  host.derivedRows.mockReset().mockResolvedValue(new Map([["rule", { findings: [{ id: "one" }] }]]));
  host.readVersion.mockReset().mockResolvedValue({ epoch: "epoch", generation: 2 });
});

describe("codebase scan knowledge adapter", () => {
  it("joins the plan and its stored facts and reopens only the current overview digest", async () => {
    const scan = await loadScanKnowledge({} as never, "/ws");
    expect(host.backgroundPlan).toHaveBeenCalledOnce();
    expect(scan.facts).toEqual({ indexedFiles: 2, findings: 1 });
    scan.overview.write("version-a", "old overview");
    scan.overview.write("version-b", "new overview");

    const reopened = await loadScanKnowledge({} as never, "/ws");
    expect(reopened.overview.read("version-a")).toBeUndefined();
    expect(reopened.overview.read("version-b")).toBe("new overview");
    expect(host.meta.size).toBe(1);
  });

  it("keeps fresh file coverage and excludes graph-wide findings after an edit or concurrent update", async () => {
    host.readManifest.mockResolvedValueOnce({
      epoch: "epoch", generation: 2, files: new Map([["src/a.ts", { contentHash: "stale" }], ["src/b.ts", { contentHash: "b" }]]),
    });
    expect((await loadScanKnowledge({} as never, "/ws")).facts).toEqual({ indexedFiles: 1 });
    expect(host.derivedRows).not.toHaveBeenCalled();

    host.readVersion.mockResolvedValueOnce({ epoch: "epoch", generation: 3 });
    expect((await loadScanKnowledge({} as never, "/ws")).facts).toEqual({ indexedFiles: 2 });
  });
});
