import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { expect, it, vi } from "vitest";
import { WorkspaceSymbolIndex } from "./node-symbols.js";

it("regression: chat symbol lookups never start a cold or dirty refresh and see the result of an explicit scan", async () => {
  const root = await mkdtemp(join(tmpdir(), "bf-chat-symbols-"));
  try {
    await writeFile(join(root, "app.ts"), "export function sample() {}");
    const extract = vi.fn(() => [{ name: "sample", kind: "function" as const, line: 1, exported: true }]);
    const index = new WorkspaceSymbolIndex(root, { extractor: { id: "test", extract } });
    expect((await index.find("sample", { snapshotOnly: true })).total).toBe(0);
    expect(extract).not.toHaveBeenCalled();
    await index.refresh();
    await writeFile(join(root, "app.ts"), "export const changed = true");
    index.markDirty("app.ts");
    expect((await index.find("sample", { snapshotOnly: true })).total).toBe(1);
    expect(extract).toHaveBeenCalledTimes(1);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
