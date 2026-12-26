import { writeFileSync } from "node:fs";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, expect, it, vi } from "vitest";
import type { BuilderForceAgentsConfig } from "../config/config.js";
import { getDefaultMemoryDirs, getDefaultMemoryFilePaths } from "./internal.js";
import { getMemorySearchManager } from "./search-manager.js";
import { createOpenAIEmbeddingProviderMock } from "./test-embeddings-mock.js";
import { hasNodeSqliteSupport } from "./test-sqlite-support.js";
import type { MemorySearchManager } from "./types.js";
import "./manager.js";

const fixture = vi.hoisted(() => ({ sessionsDir: "", providerAvailable: true, failPrimary: false, fallbackAvailable: true }));
vi.mock("../config/sessions/paths.js", async (original) => ({
  ...(await original<typeof import("../config/sessions/paths.js")>()),
  resolveSessionTranscriptsDirForAgent: () => fixture.sessionsDir,
}));
vi.mock("./embeddings.js", () => ({
  createEmbeddingProvider: async ({ provider }: { provider: string }) => {
    const alternate = provider === "gemini";
    if (!(alternate ? fixture.fallbackAvailable : fixture.providerAvailable)) {
      return { provider: null, requestedProvider: provider };
    }
    const result = createOpenAIEmbeddingProviderMock({
      embedQuery: async () => [1, 0, 0],
      embedBatch: async (texts) => {
        if (!alternate && fixture.failPrimary) throw new Error("embedding unavailable");
        return texts.map(() => [1, 0, 0]);
      },
    });
    return alternate ? { provider: { ...result.provider, id: "gemini", model: "fallback" } } : result;
  },
}));

let root: string | undefined;
let manager: MemorySearchManager | undefined;
afterEach(async () => {
  await manager?.close?.();
  if (root) await fs.rm(root, { recursive: true, force: true });
  fixture.providerAvailable = true;
  fixture.failPrimary = false;
  fixture.fallbackAvailable = true;
  vi.unstubAllEnvs();
});

it.runIf(hasNodeSqliteSupport)("reindexes provider-backed session text with original JSONL line ranges", async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), "session-sync-"));
  fixture.sessionsDir = path.join(root, "transcripts");
  await fs.mkdir(fixture.sessionsDir);
  const transcript = path.join(fixture.sessionsDir, "example.jsonl");
  const rows = [
    JSON.stringify({ type: "session-meta", id: "example" }),
    "not a message",
    JSON.stringify({ type: "message", message: { role: "user", content: "The vermilion adapter is ready." } }),
    JSON.stringify({ type: "custom", data: "ignored" }),
    JSON.stringify({ type: "message", message: { role: "assistant", content: "I will use that for our next build." } }),
  ];
  await fs.writeFile(transcript, rows.join("\n"));
  const cfg: BuilderForceAgentsConfig = { agents: { defaults: { workspace: root, memorySearch: {
      experimental: { sessionMemory: true }, sources: ["sessions"], provider: "openai",
      store: { path: path.join(root, "session-index.sqlite"), vector: { enabled: false } },
      sync: { watch: false, onSearch: false, onSessionStart: false },
      query: { minScore: 0 },
    } } } };
  const open = async (): Promise<MemorySearchManager> => {
    const opened = await getMemorySearchManager({ cfg, agentId: "main" });
    if (!opened.manager) throw new Error(opened.error ?? "missing session memory manager");
    return opened.manager;
  };
  manager = await open();

  const progress = vi.fn();
  await manager.sync?.({ force: true, progress });
  expect(progress).toHaveBeenLastCalledWith(expect.objectContaining({ completed: 1, total: 1 }));
  expect(await manager.search("vermilion")).toEqual([expect.objectContaining({
    path: "sessions/example.jsonl", source: "sessions", startLine: 3, endLine: 5,
    snippet: "User: The vermilion adapter is ready.\nAssistant: I will use that for our next build.",
  })]);

  // Inserting metadata moves source positions while leaving the indexed message text unchanged.
  await fs.writeFile(transcript, [rows[0], ...rows].join("\n"));
  await manager.sync?.({ force: true });
  expect(await manager.search("vermilion")).toEqual([expect.objectContaining({ startLine: 4, endLine: 6 })]);

  await manager.close?.();
  fixture.providerAvailable = false;
  cfg.agents!.defaults!.memorySearch!.sources = ["memory", "sessions"];
  await fs.mkdir(getDefaultMemoryDirs(root)[1]!, { recursive: true });
  await fs.writeFile(getDefaultMemoryFilePaths(root)[0]!, "azure workflow\n");
  manager = await open();
  await manager.sync?.({ force: true });
  expect(await manager.search("azure")).toEqual([expect.objectContaining({ source: "memory" })]);
  expect(await manager.search("vermilion")).toEqual([expect.objectContaining({
    source: "sessions", startLine: 4, endLine: 6,
  })]);

  await manager.close?.();
  fixture.providerAvailable = true;
  await fs.rm(transcript);
  manager = await open();
  await manager.sync?.({ force: true });
  expect(manager.status().sourceCounts).toContainEqual({ source: "sessions", files: 0, chunks: 0 });
});

it.runIf(hasNodeSqliteSupport)("regression: session-only keyword sync preserves the model store and drops deleted transcripts", async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), "session-lexical-"));
  fixture.providerAvailable = false;
  fixture.sessionsDir = path.join(root, "transcripts");
  await fs.mkdir(fixture.sessionsDir);
  const transcript = path.join(fixture.sessionsDir, "example.jsonl");
  const original = path.join(root, "model.sqlite");
  await fs.writeFile(original, "untouched");
  await fs.writeFile(transcript, JSON.stringify({ type: "message", message: { role: "user", content: "vermilion" } }));
  const cfg: BuilderForceAgentsConfig = { agents: { defaults: { workspace: root, memorySearch: {
    experimental: { sessionMemory: true }, sources: ["sessions"], provider: "openai",
    store: { path: original }, sync: { watch: false, onSearch: false, onSessionStart: false },
    query: { minScore: 0 },
  } } } };
  const opened = await getMemorySearchManager({ cfg, agentId: "main" });
  if (!opened.manager) throw new Error(opened.error ?? "missing session manager");
  manager = opened.manager;
  const state = manager as unknown as { sessionsDirty: boolean; sessionsDirtyFiles: Set<string> };
  let follow: Promise<void> | undefined;
  await manager.sync?.({ progress: ({ total }) => {
    if (!total || follow) return;
    const late = path.join(fixture.sessionsDir, "late.jsonl");
    writeFileSync(late, JSON.stringify({ type: "message", message: { role: "user", content: "turquoise" } }));
    state.sessionsDirtyFiles.add(late);
    state.sessionsDirty = true;
    follow = manager!.sync!({ reason: "session-delta" });
  } });
  await follow;
  expect(await manager.search("turquoise")).toEqual([expect.objectContaining({ path: "sessions/late.jsonl" })]);
  await fs.rm(path.join(fixture.sessionsDir, "late.jsonl"));
  expect(await manager.search("vermilion")).toEqual([expect.objectContaining({ source: "sessions", startLine: 1 })]);
  await fs.rm(transcript);
  expect(await manager.search("vermilion")).toEqual([]);
  await manager.sync?.({ force: true });
  expect(manager.status().sourceCounts).toContainEqual({ source: "sessions", files: 0, chunks: 0 });
  expect(await fs.readFile(original, "utf8")).toBe("untouched");
});

it.runIf(hasNodeSqliteSupport).each([true, false])(
  "regression: in-flight provider fallback (available=%s) leaves the primary database intact",
  async (available) => {
    vi.stubEnv("BUILDERFORCE_AGENTS_TEST_MEMORY_UNSAFE_REINDEX", "0");
    root = await fs.mkdtemp(path.join(os.tmpdir(), "fallback-db-"));
    fixture.sessionsDir = path.join(root, "transcripts");
    await fs.mkdir(fixture.sessionsDir);
    const file = path.join(fixture.sessionsDir, "example.jsonl");
    const row = (content: string) => JSON.stringify({ type: "message", message: { role: "user", content } });
    await fs.writeFile(file, row("vermilion"));
    const cfg: BuilderForceAgentsConfig = { agents: { defaults: { workspace: root, memorySearch: {
      experimental: { sessionMemory: true }, sources: ["sessions"], provider: "openai", fallback: "gemini",
      store: { path: path.join(root, "notes.sqlite"), vector: { enabled: false } },
      sync: { watch: false, onSearch: false, onSessionStart: false }, query: { minScore: 0 },
    } } } };
    const opened = await getMemorySearchManager({ cfg, agentId: "main" });
    if (!opened.manager) throw new Error(opened.error ?? "missing session manager");
    manager = opened.manager;
    await manager.sync?.({ force: true });
    const primary = manager.status().dbPath!;
    const before = await fs.readFile(primary);
    const internals = manager as unknown as {
      provider: { embedQuery(text: string): Promise<number[]> };
      searchVector(vector: number[], limit: number): Promise<unknown[]>;
    };
    const compare = vi.spyOn(internals, "searchVector");
    let started!: () => void;
    let release!: () => void;
    const querying = new Promise<void>((resolve) => { started = resolve; });
    const gate = new Promise<void>((resolve) => { release = resolve; });
    vi.spyOn(internals.provider, "embedQuery").mockImplementationOnce(async () => {
      started();
      await gate;
      return [1, 0, 0];
    });
    const delayed = manager.search("turquoise");
    await querying;
    await fs.writeFile(file, row("turquoise"));
    Object.assign(fixture, { failPrimary: true, fallbackAvailable: available });
    await manager.sync?.({ force: true });
    release();
    expect((await delayed).length).toBeGreaterThan(0);
    expect(compare).not.toHaveBeenCalled();
    expect(manager.status().dbPath).not.toBe(primary);
    expect(await fs.readFile(primary)).toEqual(before);
    expect((await manager.search("turquoise")).length).toBeGreaterThan(0);
  },
);
