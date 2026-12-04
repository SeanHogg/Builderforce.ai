import type { KnowledgeGraph } from "@seanhogg/builderforce-memory/knowledge";
import { describe, expect, it, vi } from "vitest";

vi.mock("../knowledgeService", () => ({ loadGraph: vi.fn(), log: vi.fn(), workspaceFolders: () => [] }));
vi.mock("../knowledgeRoots", () => ({
  knowledgeRootId: () => "mine",
  rootById: (id: string) => (id === "mine" ? { rootPath: "/mine" } : undefined),
}));
vi.mock("../sourcePort", () => ({ MAX_SOURCE_FILE_BYTES: 1, resolveInsideRoot: vi.fn() }));

import { dossierCapabilityFor } from "./dossierHost";
import { KnowledgeDossier } from "./knowledgeDossier";

const graph: KnowledgeGraph = {
  scope: { rootId: "mine", packs: ["code"], digest: "v1" },
  nodes: [{ ref: "src:mine::a.ts", kind: "file", label: "a.ts", pack: "code", importance: 1, origin: "extracted" }],
  edges: [], findings: [],
  stats: { sources: 1, nodes: 1, edges: 0, stale: 0, truncated: false },
};

const service = (): KnowledgeDossier => new KnowledgeDossier({
  graphOf: async () => ({ graph, version: "v1" }),
  rootPath: () => undefined,
  headOf: async () => undefined,
  historyOf: async () => undefined,
  readText: async () => undefined,
  onError: () => undefined,
});

describe("the editor's code dossier", () => {
  it("regression: no scope means the whole root (nodes carry `ref`, and no system node exists)", async () => {
    expect((await service().dossier({ rootId: "mine" })).scope).toBe("mine");
  });

  it("regression: a root the model names must be open in the workspace", async () => {
    const capability = dossierCapabilityFor("/mine", service());
    await expect(capability.dossier({ rootId: "elsewhere" })).rejects.toThrow("not open");
    await expect(capability.dossier({})).resolves.toMatchObject({ rootId: "mine" });
  });
});
