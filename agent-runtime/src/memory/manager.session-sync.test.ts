import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, expect, it, vi } from "vitest";
import { getMemorySearchManager } from "./search-manager.js";
import { createOpenAIEmbeddingProviderMock } from "./test-embeddings-mock.js";
import { hasNodeSqliteSupport } from "./test-sqlite-support.js";
import type { MemorySearchManager } from "./types.js";
import "./manager.js";

const fixture = vi.hoisted(() => ({ sessionsDir: "" }));
vi.mock("../config/sessions/paths.js", async (original) => ({
  ...(await original<typeof import("../config/sessions/paths.js")>()),
  resolveSessionTranscriptsDirForAgent: () => fixture.sessionsDir,
}));
vi.mock("./embeddings.js", () => ({
  createEmbeddingProvider: async () => createOpenAIEmbeddingProviderMock({
    embedQuery: async () => [1, 0, 0],
    embedBatch: async (texts) => texts.map(() => [1, 0, 0]),
  }),
}));

let root: string | undefined;
let manager: MemorySearchManager | undefined;
afterEach(async () => {
  await manager?.close?.();
  if (root) await fs.rm(root, { recursive: true, force: true });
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
  const opened = await getMemorySearchManager({
    cfg: { agents: { defaults: { workspace: root, memorySearch: {
      experimental: { sessionMemory: true }, sources: ["sessions"], provider: "openai",
      store: { path: path.join(root, "session-index.sqlite"), vector: { enabled: false } },
      sync: { watch: false, onSearch: false, onSessionStart: false },
      query: { minScore: 0 },
    } } } },
    agentId: "main",
  });
  manager = opened.manager ?? undefined;
  if (!manager) throw new Error(opened.error ?? "missing session memory manager");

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
  await fs.rm(transcript);
  await manager.sync?.({ force: true });
  expect(await manager.search("vermilion")).toEqual([]);
});
