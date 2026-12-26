/**
 * OWN-G035: the memory index and its embedding cache are keyed by the revision the ENGINE reports. Two revisions of one
 * model give different vectors for one text, so a cached `r1` vector must never land in an index labelled `r2`.
 */
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { BuilderForceAgentsConfig } from "../config/config.js";
import { getDefaultMemoryDirs } from "./internal.js";
import type { MemoryIndexManager } from "./index.js";
import { getRequiredMemoryIndexManager } from "./test-manager-helpers.js";

/** The engine on this machine: what it states, whether its model is loaded, and what it embedded. */
const engine = vi.hoisted(() => ({
  revision: "r1" as string | undefined,
  warm: true,
  model: "bonsai-4b-q1_0",
  texts: [] as string[],
  revisions: ["r1", "r2"],
}));

vi.mock("./embeddings.js", () => {
  const embedBatch = async (texts: string[]) => {
    if (!engine.warm) throw new Error("the local embedding model is not loaded yet");
    engine.texts.push(...texts);
    return texts.map(() => (engine.revision === "r2" ? [0, 1] : [1, 0]));
  };
  return {
    createEmbeddingProvider: async () => ({
      requestedProvider: "local",
      provider: {
        id: "local",
        model: engine.model,
        embedBatch,
        embedQuery: async (text: string) => (await embedBatch([text]))[0],
        engine: { revision: async () => engine.revision, warm: async () => engine.warm },
      },
    }),
  };
});

vi.mock("@seanhogg/builderforce-memory/knowledge", async (original) => {
  const real = await original<typeof import("@seanhogg/builderforce-memory/knowledge")>();
  return {
    ...real,
    EMBEDDER_CHAIN: real.EMBEDDER_CHAIN.map((l, i) => (i === 0 ? { ...l, acceptedRevisions: engine.revisions } : l)),
  };
});

type Internals = {
  providerKey: string;
  db: { prepare(sql: string): { all(): Array<Record<string, unknown>> } };
  readMeta(): { providerKey?: string; fingerprint?: string } | null;
  vector: { available: boolean | null };
};

describe("memory index under an engine whose embedding revision changes", () => {
  let workspaceDir = "";
  let database = "index.sqlite";
  let manager: MemoryIndexManager | undefined;

  beforeEach(async () => {
    vi.stubEnv("BUILDERFORCE_AGENTS_TEST_MEMORY_UNSAFE_REINDEX", "0");
    database = "index.sqlite";
    engine.revisions.splice(2);
    Object.assign(engine, { revision: "r1", warm: true, model: "bonsai-4b-q1_0", texts: [] });
    workspaceDir = await fs.mkdtemp(path.join(os.tmpdir(), "builderforce-mem-revision-"));
    const memDir = getDefaultMemoryDirs(workspaceDir)[1]!;
    await fs.mkdir(memDir, { recursive: true });
    await fs.writeFile(path.join(memDir, "MEMORY.md"), "The lease ends in June.");
    await fs.writeFile(path.join(memDir, "2026-01-01.md"), "Rent is due on the first.");
  });

  const close = async (): Promise<void> => {
    await manager?.close();
    manager = undefined;
  };

  afterEach(async () => {
    await close();
    vi.unstubAllEnvs();
    await fs.rm(workspaceDir, { recursive: true, force: true });
  });

  /** One start of the runtime on the workspace. */
  async function open(query: object = {}): Promise<Internals> {
    await close();
    const cfg = {
      agents: {
        defaults: {
          workspace: workspaceDir,
          memorySearch: {
            provider: "local",
            fallback: "none",
            store: { path: path.join(workspaceDir, database) },
            cache: { enabled: true },
            chunking: { tokens: 4000, overlap: 0 },
            sync: { watch: false, onSessionStart: false, onSearch: false },
            query: { minScore: 0, ...query },
          },
        },
        list: [{ id: "main", default: true }],
      },
    } as BuilderForceAgentsConfig;
    manager = await getRequiredMemoryIndexManager({ cfg, agentId: "main" });
    engine.texts = [];
    return manager as unknown as Internals;
  }

  const vectorsOf = (index: Internals): string[] =>
    index.db.prepare("SELECT embedding FROM chunks").all().map((row) => String(row.embedding));

  it("regression: r1 to r2 embeds every text again, exactly once, and no cached r1 vector remains", async () => {
    await open();
    await manager!.sync();
    expect(engine.texts).toHaveLength(2);

    engine.revision = "r2";
    const next = await open();
    await manager!.sync();
    expect(engine.texts).toHaveLength(2);
    expect(vectorsOf(next)).toEqual(["[0,1]", "[0,1]"]);

    // The next sync, and the next start, have nothing to do.
    await manager!.sync();
    const again = await open();
    await manager!.sync();
    expect(engine.texts).toEqual([]);
    expect(vectorsOf(again)).toEqual(["[0,1]", "[0,1]"]);
    if (again.vector.available) expect(again.readMeta()?.fingerprint).toBe("emb1|bfi|bonsai-4b-q1_0|r2|2|last-token|l2");
  });

  it("regression: r1 to r1 keeps the key installed indexes have, and a full reindex reuses the cache", async () => {
    const first = await open();
    await manager!.sync();
    const key = first.readMeta()?.providerKey;
    // sha256 of {"provider":"local","model":"bonsai-4b-q1_0"}: the key before revisions were in it.
    const { hashText } = await import("./internal.js");
    expect(key).toBe(hashText(JSON.stringify({ provider: "local", model: "bonsai-4b-q1_0" })));

    const next = await open();
    await manager!.sync();
    expect(engine.texts).toEqual([]);
    await manager!.sync({ force: true });
    expect(engine.texts).toEqual([]);
    expect(vectorsOf(next)).toEqual(["[1,0]", "[1,0]"]);
  });

  it("regression: a user's own GGUF gets a new label when the engine's revision changes", async () => {
    engine.model = "/models/mine.gguf";
    await open();
    await manager!.sync();
    engine.revision = "r2";
    const next = await open();
    await manager!.sync();
    expect(engine.texts).toHaveLength(2);
    expect(vectorsOf(next)).toEqual(["[0,1]", "[0,1]"]);
    if (next.vector.available) expect(next.readMeta()?.fingerprint).toMatch(/\|r2\|2\|/);
  });

  it("regression: an unknown revision (the addon did not load) rebuilds nothing and writes no key or label as r1", async () => {
    engine.revision = "r2";
    const stored = await open();
    await manager!.sync();
    const meta = stored.readMeta();

    Object.assign(engine, { revision: undefined, warm: false });
    const unknown = await open();
    await manager!.sync();
    expect(unknown.readMeta()).toEqual(meta);
    expect(vectorsOf(unknown)).toEqual(["[0,1]", "[0,1]"]);
    // A rebuild asked for by the user makes no vector either, and leaves the index as it was.
    await expect(manager!.sync({ force: true })).rejects.toThrow(/embedding/);
    expect(unknown.readMeta()).toEqual(meta);
    expect(engine.texts).toEqual([]);
    // Searches still answer, without comparing vectors.
    expect((await manager!.search("lease")).length).toBeGreaterThan(0);

    Object.assign(engine, { revision: "r2", warm: true });
    await open();
    await manager!.sync();
    expect(engine.texts).toEqual([]);
  });

  it("regression: an engine that states r2 but cannot embed starts no rebuild; once it can, there is exactly one", async () => {
    await open();
    await manager!.sync();
    Object.assign(engine, { revision: "r2", warm: false });
    const cold = await open();
    const meta = cold.readMeta();
    await manager!.sync();
    expect(cold.readMeta()).toEqual(meta);
    expect(vectorsOf(cold)).toEqual(["[1,0]", "[1,0]"]);

    engine.warm = true;
    await manager!.sync();
    expect(engine.texts).toHaveLength(2);
    expect(vectorsOf(cold)).toEqual(["[0,1]", "[0,1]"]);
  });

  it("regression: before the rebuild an r2 query is not compared with r1 vectors", async () => {
    await open();
    await manager!.sync();
    engine.revision = "r2";
    await open();
    const hits = await manager!.search("lease");
    expect(hits.length).toBeGreaterThan(0);
    expect(engine.texts).toEqual([]);
  });

  it("regression: with hybrid search off, that query is answered from the stored texts", async () => {
    const query = { hybrid: { enabled: false } };
    await open(query);
    await manager!.sync();
    engine.revision = "r2";
    await open(query);
    const hits = await manager!.search("when does the lease end");
    expect(hits.map((hit) => path.basename(hit.path))).toEqual(["MEMORY.md"]);
    expect(engine.texts).toEqual([]);
  });

  it("regression: an r1 engine leaves an r2 index as it is, so two apps on one store do not embed it in turns", async () => {
    engine.revision = "r2";
    await open();
    await manager!.sync();
    engine.revision = "r1";
    const older = await open();
    const meta = older.readMeta();
    await manager!.sync();
    expect(engine.texts).toEqual([]);
    expect(older.readMeta()).toEqual(meta);
    expect(vectorsOf(older)).toEqual(["[0,1]", "[0,1]"]);
    expect((await manager!.search("lease")).length).toBeGreaterThan(0);
  });

  it.each(["bonsai-4b-q1_0", "/models/mine.gguf"])(
    "regression: %s keeps its r2 database through a cold start, r4 rebuild and rollback",
    async (model) => {
      if (model.startsWith("/")) database = "index";
      Object.assign(engine, { model, revision: "r2" });
      await open();
      await manager!.sync();
      const oldFile = manager!.status().dbPath!;
      await close();
      const before = await fs.readFile(oldFile);

      engine.revisions.push("r4");
      Object.assign(engine, { revision: undefined, warm: false });
      const cold = await open();
      const nextFile = manager!.status().dbPath!;
      expect(nextFile).toBe(oldFile.replace(/(\.sqlite)?$/, ".r4$1"));
      expect(cold.db.prepare("SELECT * FROM embedding_cache").all()).toEqual([]);
      expect((await manager!.search("lease")).length).toBeGreaterThan(0);
      await manager!.sync();
      expect(engine.texts).toEqual([]);
      expect(vectorsOf(cold)).toEqual(["[0,1]", "[0,1]"]);

      engine.revision = "r4";
      await manager!.sync();
      expect(engine.texts).toEqual([]);

      // Restart before completing the rebuild. No r2 vector may answer an r4 query.
      engine.warm = true;
      const ready = await open();
      expect((await manager!.search("lease")).length).toBeGreaterThan(0);
      expect(engine.texts).toEqual([]);
      await manager!.sync();
      expect(engine.texts).toHaveLength(2);
      expect(vectorsOf(ready)).toEqual(["[1,0]", "[1,0]"]);
      await close();
      expect(await fs.readFile(oldFile)).toEqual(before);

      // The upgraded host can still load an old engine. Its r2 query must stay lexical.
      engine.revision = "r2";
      const held = await open();
      await manager!.sync();
      expect(manager!.status().dbPath).toBe(nextFile);
      expect((await manager!.search("lease")).length).toBeGreaterThan(0);
      expect(engine.texts).toEqual([]);
      expect(vectorsOf(held)).toEqual(["[1,0]", "[1,0]"]);

      engine.revisions.splice(2);
      const rollback = await open();
      expect(manager!.status().dbPath).toBe(oldFile);
      await manager!.sync();
      expect(engine.texts).toEqual([]);
      expect(vectorsOf(rollback)).toEqual(["[0,1]", "[0,1]"]);
    },
  );
});
