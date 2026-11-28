import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, expect, it, vi } from "vitest";
import { getDefaultMemoryDirs, getDefaultMemoryFilePaths } from "./internal.js";
import { getMemorySearchManager } from "./search-manager.js";
import type { MemorySearchManager } from "./types.js";
// Compile the two lazy backends before the integration test's elapsed-time cap.
import "./manager.js";
import "./workspace-markdown-manager.js";

vi.mock("./embeddings.js", () => ({
  createEmbeddingProvider: async () => ({ provider: null, requestedProvider: "auto" }),
}));
const qmd = vi.hoisted(() => ({ create: vi.fn(async () => null) }));
vi.mock("./qmd-manager.js", () => ({ QmdMemoryManager: qmd }));

let workspace: string | undefined;
let manager: MemorySearchManager | undefined;

afterEach(async () => {
  await manager?.close?.();
  if (workspace) await fs.rm(workspace, { force: true, recursive: true });
});

it("uses the shared workspace index for default lexical notes and refreshes removed files", async () => {
  workspace = await fs.mkdtemp(path.join(os.tmpdir(), "builderforce-note-index-"));
  const [legacy, canonical] = getDefaultMemoryDirs(workspace);
  await fs.mkdir(canonical, { recursive: true });
  await fs.mkdir(legacy, { recursive: true });
  const note = path.join(canonical, "2026-11-28.md");
  await fs.writeFile(path.join(workspace, "README.md"), "outside-corpus unselectedtincture\n");
  await fs.writeFile(getDefaultMemoryFilePaths(workspace)[0]!, "# Personal notes\n\nRotation cadence is fortnightly.\n");
  await fs.writeFile(note, "# Daybook\n\nThe vermilion adapter is ready.\n");

  const result = await getMemorySearchManager({
    cfg: { agents: { defaults: { workspace } } },
    agentId: "main",
  });
  expect(result.error).toBeUndefined();
  expect(result.manager).not.toBeNull();
  manager = result.manager ?? undefined;
  if (!manager) throw new Error("missing memory manager");

  const progress = vi.fn();
  await manager.sync?.({ force: true, progress });
  expect(manager.status()).toMatchObject({ files: 2, custom: { index: "workspace-markdown" } });
  expect(progress).toHaveBeenCalledWith({ completed: 2, total: 2 });
  expect(manager.status().dbPath).toMatch(/\.notes\.idx$/);
  expect(await manager.search("vermilion")).toEqual([
    expect.objectContaining({
      path: ".builderforce/memory/2026-11-28.md",
      startLine: 1,
      snippet: expect.stringContaining("The vermilion adapter is ready."),
      score: 1,
      source: "memory",
    }),
  ]);
  expect(await manager.search("unselectedtincture")).toEqual([]);
  const scoped = await getMemorySearchManager({
    cfg: { agents: { defaults: { workspace, memorySearch: { extraPaths: ["README.md"] } } } },
    agentId: "main",
  });
  expect(scoped.manager).not.toBeNull();
  try {
    await scoped.manager?.sync?.({ force: true });
    expect(scoped.manager?.status().dbPath).not.toBe(manager.status().dbPath);
    expect(await scoped.manager?.search("unselectedtincture")).toEqual([expect.objectContaining({ path: "README.md" })]);
    expect(await manager.search("unselectedtincture")).toEqual([]);
  } finally {
    await scoped.manager?.close?.();
  }
  expect(await manager.readFile({ relPath: ".builderforce/MEMORY.md", from: 3, lines: 1 })).toEqual({
    path: ".builderforce/MEMORY.md", text: "Rotation cadence is fortnightly.",
  });
  expect(await manager.readFile({ relPath: ".builderforce/memory/2026-11-28.md", from: 3, lines: 1 })).toEqual({
    path: ".builderforce/memory/2026-11-28.md", text: "The vermilion adapter is ready.",
  });
  await expect(manager.readFile({ relPath: "README.md" })).rejects.toThrow("path required");
  await fs.rm(note);
  await manager.sync?.({ force: true });
  expect(await manager.search("vermilion")).toEqual([]);

  await manager.close?.();
  const failover = await getMemorySearchManager({
    cfg: { memory: { backend: "qmd", qmd: {} }, agents: { defaults: { workspace } } },
    agentId: "main",
  });
  expect(qmd.create).toHaveBeenCalledOnce();
  manager = failover.manager ?? undefined;
  expect(manager?.status()).toMatchObject({ files: 1, custom: { index: "workspace-markdown" } });
  expect(await manager?.search("fortnightly")).toHaveLength(1);
});
