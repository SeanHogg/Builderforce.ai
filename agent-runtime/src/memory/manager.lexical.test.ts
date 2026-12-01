import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, expect, it, vi } from "vitest";
import { getDefaultMemoryDirs, getDefaultMemoryFilePaths } from "./internal.js";
import { getMemorySearchManager } from "./search-manager.js";
import { hasNodeSqliteSupport } from "./test-sqlite-support.js";
import type { MemorySearchManager } from "./types.js";
// Compile the lazy backend before the integration test's elapsed-time cap.
import "./manager.js";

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
  manager = undefined;
  workspace = undefined;
  vi.unstubAllEnvs();
});

it.runIf(hasNodeSqliteSupport)("uses the shared SQLite index for default lexical notes and refreshes removed files", async () => {
  workspace = await fs.mkdtemp(path.join(os.tmpdir(), "builderforce-note-index-"));
  vi.stubEnv("BUILDERFORCE_AGENTS_STATE_DIR", path.join(workspace, "state"));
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
  expect(manager.status()).toMatchObject({ files: 2, custom: { searchMode: "fts-only" } });
  expect(progress).toHaveBeenCalledWith(expect.objectContaining({ completed: 2, total: 2 }));
  expect(manager.status().dbPath).toMatch(/\.notes-[a-f0-9]{24}\.sqlite$/);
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
  expect(manager?.status()).toMatchObject({ files: 1, custom: { searchMode: "fts-only" } });
  expect(await manager?.search("fortnightly")).toHaveLength(1);
});

it.runIf(hasNodeSqliteSupport)("guards an explicit index before refreshing narrowed roots and a changed workspace", async () => {
  workspace = await fs.mkdtemp(path.join(os.tmpdir(), "builderforce-note-scope-"));
  const store = { path: path.join(workspace, "shared.sqlite") };
  const sync = { watch: false, onSearch: false, onSessionStart: false };
  const first = path.join(workspace, "first");
  const second = path.join(workspace, "second");
  for (const root of [first, second]) await fs.mkdir(getDefaultMemoryDirs(root)[1]!, { recursive: true });
  await fs.writeFile(path.join(first, "README.md"), "selectedtincture\n");
  await fs.writeFile(getDefaultMemoryFilePaths(first)[0]!, "commonword granite\n");
  await fs.writeFile(getDefaultMemoryFilePaths(second)[0]!, "commonword marble\n");
  const open = async (root: string, extraPaths: string[] = []) => {
    const result = await getMemorySearchManager({
      cfg: { agents: { defaults: { workspace: root, memorySearch: { store, sync, extraPaths } } } },
      agentId: "main",
    });
    if (!result.manager) throw new Error(result.error ?? "missing manager");
    return result.manager;
  };
  manager = await open(first, ["README.md"]);
  await manager.sync?.({ force: true });
  expect(await manager.search("selectedtincture")).toHaveLength(1);
  await manager.close?.();

  manager = await open(first);
  expect(await manager.search("selectedtincture")).toEqual([]);
  expect(await manager.search("commonword")).toEqual([expect.objectContaining({ snippet: "commonword granite\n" })]);
  await manager.close?.();

  manager = await open(second);
  expect(manager.status().dbPath).toBe(store.path);
  expect(await manager.search("commonword")).toEqual([]);
  await manager.sync?.({ force: true });
  expect(await manager.search("commonword")).toEqual([expect.objectContaining({ snippet: "commonword marble\n" })]);
});

it.runIf(hasNodeSqliteSupport)("searches the same stored chunks when SQLite FTS5 is unavailable", async () => {
  workspace = await fs.mkdtemp(path.join(os.tmpdir(), "builderforce-note-no-fts-"));
  await fs.mkdir(getDefaultMemoryDirs(workspace)[1]!, { recursive: true });
  await fs.writeFile(getDefaultMemoryFilePaths(workspace)[0]!, "the garnet connector\n");
  const result = await getMemorySearchManager({
    cfg: { agents: { defaults: { workspace, memorySearch: { store: { path: path.join(workspace, "notes.sqlite") } } } } },
    agentId: "main",
  });
  if (!result.manager) throw new Error(result.error ?? "missing manager");
  manager = result.manager;
  const { fts } = manager as MemorySearchManager & { fts: { available: boolean } };
  fts.available = false;

  await manager.sync?.({ force: true });
  expect(manager.status()).toMatchObject({ files: 1, chunks: 1, fts: { available: false } });
  expect(await manager.search("garnet")).toEqual([expect.objectContaining({ snippet: "the garnet connector\n", score: 1 })]);
});

it.runIf(hasNodeSqliteSupport)("regression: reads the stored chunks once per search when FTS5 is unavailable, not once per keyword", async () => {
  workspace = await fs.mkdtemp(path.join(os.tmpdir(), "builderforce-note-no-fts-once-"));
  await fs.mkdir(getDefaultMemoryDirs(workspace)[1]!, { recursive: true });
  await fs.writeFile(getDefaultMemoryFilePaths(workspace)[0]!, "the garnet connector feeds the cobalt relay\n");
  const result = await getMemorySearchManager({
    cfg: { agents: { defaults: { workspace, memorySearch: { store: { path: path.join(workspace, "notes.sqlite") } } } } },
    agentId: "main",
  });
  if (!result.manager) throw new Error(result.error ?? "missing manager");
  manager = result.manager;
  const internals = manager as MemorySearchManager & {
    fts: { available: boolean };
    db: { prepare(sql: string): unknown };
  };
  internals.fts.available = false;
  await manager.sync?.({ force: true });

  const prepare = vi.spyOn(internals.db, "prepare");
  const hits = await manager.search("garnet cobalt relay");
  expect(hits).toEqual([expect.objectContaining({ snippet: expect.stringContaining("garnet connector") })]);
  const chunkScans = prepare.mock.calls.filter(([sql]) => /SELECT id, path, start_line, end_line, text, embedding, source\s+FROM chunks/.test(sql));
  expect(chunkScans).toHaveLength(1);
});
