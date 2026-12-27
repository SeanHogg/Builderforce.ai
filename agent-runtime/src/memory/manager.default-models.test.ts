/**
 * Two runtimes with different default embedding models on one configured memory database: each keeps its own index, and the
 * newer one starts from the older one's.
 */
import syncFs from "node:fs";
import fs from "node:fs/promises";
import { modelStorePath, startFromEarlierStore } from "./model-store.js";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { BuilderForceAgentsConfig } from "../config/config.js";
import type { MemoryIndexManager } from "./index.js";
import { getDefaultMemoryDirs } from "./internal.js";
import { getRequiredMemoryIndexManager } from "./test-manager-helpers.js";

const BONSAI = "bonsai-4b-q1_0";
const QWEN = "qwen3-embedding-0.6b-q8_0";
/** The runtime that is running: its default model (first of the chain), and what its engine does. */
const runtime = vi.hoisted(() => ({
  chain: [] as Array<{ engine: string; model: string }>,
  known: [] as Array<{ engine: string; model: string; acceptedRevisions?: string[] }>,
  warm: true,
  id: "local",
  texts: [] as string[],
  /** What the engine rejects with; `asked` counts the tries. */
  refusal: "",
  asked: 0,
  providers: [] as string[],
}));

const REFUSAL = "embedding_refused: this file names end token 151645, and qwen3-embedding-0.6b is embedded with end token 151643";

vi.mock("./embeddings.js", () => ({
  createEmbeddingProvider: async ({ provider }: { provider: string }) => {
    runtime.providers.push(provider);
    const { model } = runtime.chain[0]!;
    const embedBatch = async (texts: string[]) => {
      runtime.asked++;
      if (runtime.refusal) throw new Error(runtime.refusal);
      if (!runtime.warm) throw new Error("the local embedding model is not loaded yet");
      runtime.texts.push(...texts);
      return texts.map(() => (model === "bonsai-4b-q1_0" ? [1, 0] : [0, 1, 0]));
    };
    const revision = async () => (model === "bonsai-4b-q1_0" ? "r2" : "r3");
    return {
      requestedProvider: "local",
      provider: {
        id: runtime.id, model, embedBatch,
        embedQuery: async (text: string) => (await embedBatch([text]))[0],
        ...(runtime.id === "local" ? { engine: { revision, warm: async () => runtime.warm } } : {}),
      },
    };
  },
}));

vi.mock("@seanhogg/builderforce-memory/knowledge", async (original) => {
  const real = await original<typeof import("@seanhogg/builderforce-memory/knowledge")>();
  const bonsai = { ...real.EMBEDDER_CHAIN.find((l) => l.id === "bonsai")!, acceptedRevisions: ["r1", "r2"] };
  const qwen = { ...bonsai, id: "qwen3-embedding", model: "qwen3-embedding-0.6b-q8_0", revision: "r3", acceptedRevisions: ["r3"] };
  runtime.known.push(bonsai, qwen);
  runtime.chain.push(bonsai);
  return { ...real, EMBEDDER_CHAIN: runtime.chain };
});

vi.mock("@builderforce/agent-tools/knowledge-index.js", async (original) => ({
  ...await original<typeof import("@builderforce/agent-tools/knowledge-index.js")>(),
  nativeEmbedderChain: () => runtime.chain,
}));

type Internals = { db: { prepare(sql: string): { all(): Array<Record<string, unknown>> } } };

describe("two default embedding models on one memory database", () => {
  let workspaceDir = "";
  let manager: MemoryIndexManager | undefined;
  let configured = "";
  let later = "";

  beforeEach(async () => {
    vi.stubEnv("BUILDERFORCE_AGENTS_TEST_MEMORY_UNSAFE_REINDEX", "0");
    Object.assign(runtime, { warm: true, id: "local", refusal: "", providers: [] });
    workspaceDir = await fs.mkdtemp(path.join(os.tmpdir(), "builderforce-mem-models-"));
    configured = path.join(workspaceDir, "index.sqlite");
    later = path.join(workspaceDir, `index.${QWEN}.sqlite`);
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

  /** One start of the runtime whose default is Bonsai (`old`) or Qwen (`new`), up to its first sync. */
  async function start(build: "old" | "new", sync = true, query: object = {}, fallback = "none"): Promise<Internals> {
    await close();
    const [bonsai, qwen] = runtime.known;
    runtime.chain.splice(0, runtime.chain.length, ...(build === "old" ? [bonsai!] : [qwen!, bonsai!]));
    const cfg = {
      agents: {
        defaults: {
          workspace: workspaceDir,
          memorySearch: {
            provider: "local", fallback, store: { path: configured }, cache: { enabled: true },
            chunking: { tokens: 4000, overlap: 0 },
            sync: { watch: false, onSessionStart: false, onSearch: false },
            query,
          },
        },
        list: [{ id: "main", default: true }],
      },
    } as BuilderForceAgentsConfig;
    manager = await getRequiredMemoryIndexManager({ cfg, agentId: "main" });
    runtime.texts = [];
    if (sync) await manager.sync();
    return manager as unknown as Internals;
  }

  const vectorsOf = (index: Internals): string[] =>
    index.db.prepare("SELECT embedding FROM chunks").all().map((row) => String(row.embedding));

  it("regression: taking turns, each embeds its notes once and neither touches the other's file", async () => {
    await start("old");
    expect(runtime.texts).toHaveLength(2);
    await close();
    const before = await fs.readFile(configured);

    expect(vectorsOf(await start("new"))).toEqual(["[0,1,0]", "[0,1,0]"]);
    expect(runtime.texts).toHaveLength(2);
    await close();
    expect((await fs.readFile(configured)).equals(before)).toBe(true);

    for (let turn = 0; turn < 3; turn++) {
      expect(vectorsOf(await start("old"))).toEqual(["[1,0]", "[1,0]"]);
      expect(runtime.texts).toEqual([]);
      expect(vectorsOf(await start("new"))).toEqual(["[0,1,0]", "[0,1,0]"]);
      expect(runtime.texts).toEqual([]);
    }
  });

  it("regression: until its model is loaded, the new runtime answers from the old one's texts and embeds nothing", async () => {
    // Under both settings, at the default minimum score, for a question and not only a keyword.
    await start("old");
    runtime.warm = false;
    for (const query of [{}, { hybrid: { enabled: false } }]) {
      await start("new", false, query);
      expect(manager!.status().dbPath).toBe(later);
      const hits = await manager!.search("when does the lease end");
      expect(hits.map((hit) => path.basename(hit.path))).toContain("MEMORY.md");
      await expect(manager!.sync()).rejects.toThrow(/embedding/);
      expect((await manager!.search("when does the lease end")).length).toBeGreaterThan(0);
      expect(runtime.texts).toEqual([]);
    }
    runtime.warm = true;
    await manager!.sync();
    expect(runtime.texts).toHaveLength(2);
  });

  it("regression: the copy holds no vector cache of the other model, and leaves no part behind", async () => {
    await start("old");
    const next = await start("new", false);
    expect(next.db.prepare("SELECT * FROM embedding_cache").all()).toEqual([]);
    expect((await fs.readdir(workspaceDir)).filter((name) => name.startsWith("index.")).toSorted()).toEqual([
      path.basename(later), path.basename(configured),
    ].toSorted());
  });

  it("regression: a model file the engine refuses is not retried as a server error", async () => {
    await start("new", false);
    for (const refusal of [REFUSAL, `openai embeddings failed: 422 {"error":{"message":"${REFUSAL}"}}`]) {
      Object.assign(runtime, { refusal, asked: 0 });
      await expect(manager!.sync({ force: true })).rejects.toThrow(/embedding_refused/);
      // Once for each of the two notes, which are indexed side by side.
      expect(runtime.asked).toBe(2);
      expect((await manager!.search("lease")).length).toBeGreaterThan(0);
    }
  });

  it("regression: cold and refused local models keep keyword search even with a hosted fallback", async () => {
    await start("old");
    await start("new", false, {}, "openai");
    runtime.warm = false;
    await expect(manager!.sync()).rejects.toThrow(/not loaded/);
    expect((await manager!.search("lease")).length).toBeGreaterThan(0);
    Object.assign(runtime, { warm: true, refusal: REFUSAL });
    await expect(manager!.sync()).rejects.toThrow(/embedding_refused/);
    expect(runtime.providers).not.toContain("openai");
  });

  it("regression: fresh local stores without hybrid search keep text until the model is warm", async () => {
    const index = await start("new", false, { hybrid: { enabled: false } }, "openai");
    runtime.warm = false;
    await expect(manager!.sync()).rejects.toThrow(/not loaded/);
    expect((await manager!.search("lease")).map((hit) => path.basename(hit.path))).toContain("MEMORY.md");
    runtime.warm = true;
    for (const refusal of ["model_file_refused: expected 503 bytes", "Local embedding file changed.", REFUSAL]) {
      Object.assign(runtime, { refusal, asked: 0 });
      await expect(manager!.sync()).rejects.toThrow(refusal);
      expect(runtime.asked).toBe(2);
      expect((await manager!.search("lease")).length).toBeGreaterThan(0);
    }
    expect(runtime.providers).not.toContain("openai");
    runtime.refusal = "";
    await manager!.sync();
    expect(vectorsOf(index)).toEqual(["[0,1,0]", "[0,1,0]"]);
    expect(runtime.texts).toHaveLength(2);
  });

  it("regression: Qwen starts from the newest Bonsai r4 sibling and leaves it unchanged", async () => {
    await start("old");
    await close();
    const r4 = path.join(workspaceDir, "index.r4.sqlite");
    await fs.rename(configured, r4);
    const before = await fs.readFile(r4);
    const general = runtime.known[0]!;
    runtime.known[0] = { ...general, acceptedRevisions: ["r1", "r2", "r4"] };
    try {
      runtime.warm = false;
      await start("new", false);
      expect((await manager!.search("lease")).length).toBeGreaterThan(0);
      expect((await fs.readFile(r4)).equals(before)).toBe(true);
      expect(manager!.status().dbPath).toBe(later);
    } finally {
      runtime.known[0] = general;
    }
  });

  it("regression: with its own index stored and no model loaded, the texts answer", async () => {
    await start("new");
    runtime.warm = false;
    const hits = await manager!.search("when does the lease end");
    expect(hits.map((hit) => path.basename(hit.path))).toContain("MEMORY.md");
  });

  it("an old file that cannot be read is left alone, and the new index is built from the notes", async () => {
    await fs.writeFile(configured, "not a database, but long enough to be read as one");
    expect(vectorsOf(await start("new"))).toHaveLength(2);
    expect(await fs.readFile(configured, "utf8")).toMatch(/^not a database/);
  });

  it("regression: hosted and custom models never rebuild another model's file", async () => {
    await start("old", false);
    expect(manager!.status().dbPath).toBe(configured);
    runtime.id = "voyage";
    await start("new", false);
    const hosted = manager!.status().dbPath;
    expect(hosted).toBe(modelStorePath(configured, { id: "voyage", model: QWEN }));
    const paths = [configured, later, hosted, ...["local", "voyage", "openai"].map((id) =>
      modelStorePath(configured, { id, model: "../../custom" }))];
    expect(new Set(paths).size).toBe(paths.length);
    for (const file of paths) expect(path.dirname(file!)).toBe(workspaceDir);
    expect(modelStorePath(configured, { id: "local", model: BONSAI })).toBe(configured);
  });

  it("regression: a concurrent database creator keeps its own file", async () => {
    await start("old");
    await close();
    runtime.chain.splice(0, runtime.chain.length, runtime.known[1]!, runtime.known[0]!);
    const create = () => syncFs.writeFileSync(later, "winner", { flag: "wx" });
    const { renameSync, linkSync } = syncFs;
    const rename = vi.spyOn(syncFs, "renameSync").mockImplementation((from, to) => {
      if (to === later) create();
      return renameSync(from, to);
    });
    const link = vi.spyOn(syncFs, "linkSync").mockImplementation((from, to) => {
      if (to === later) create();
      return linkSync(from, to);
    });
    try {
      startFromEarlierStore(configured, later);
      expect(await fs.readFile(later, "utf8")).toBe("winner");
    } finally {
      rename.mockRestore();
      link.mockRestore();
    }
  });
});
