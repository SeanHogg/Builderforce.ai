import { describe, expect, it } from "vitest";
import { CONTEXT_PREFETCH_ROWS } from "@builderforce/agent-tools/prefetch";

describe("the editor's PreFetch registry: context rows", () => {
  it("registers every shared context row that declares the vscode surface", async () => {
    const { VSCODE_PREFETCH_REGISTRY, VSCODE_CONTEXT_EXECUTOR_IDS } = await import("./executors");
    const declared = CONTEXT_PREFETCH_ROWS.filter((r) => r.surfaces.includes("vscode")).map((r) => r.id);
    const ids = VSCODE_PREFETCH_REGISTRY.map((a) => a.id);
    for (const id of declared) expect(ids).toContain(id);
    // Nothing is registered that the editor has no executor for.
    for (const row of CONTEXT_PREFETCH_ROWS) if (!VSCODE_CONTEXT_EXECUTOR_IDS.includes(row.id)) expect(ids).not.toContain(row.id);
  });

  it("regression: memory.answer (no gate executor on any host) is not in the registry", async () => {
    const { VSCODE_PREFETCH_REGISTRY } = await import("./executors");
    expect(VSCODE_PREFETCH_REGISTRY.map((a) => a.id)).not.toContain("memory.answer");
  });
});
