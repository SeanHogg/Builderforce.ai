/**
 * MEM-G117, non-live: the registered memory-lancedb tools on the ONE memory tool contract. LanceDB, the
 * OpenAI embeddings client and the fingerprint file are replaced with in-memory doubles, so this runs in
 * every test pass (the live e2e in index.test.ts needs an OpenAI key).
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { isToolResultError } from "../../src/agents/embedded-subscribe.tools.js";

type Row = { id: string; text: string; vector: number[]; importance: number; category: string; createdAt: number };

const doubles = vi.hoisted(() => {
  const rows: Row[] = [];
  const table = {
    add: vi.fn(async (added: Row[]) => {
      rows.push(...added);
    }),
    delete: vi.fn(async (_filter: string) => {}),
    vectorSearch: (_vector: number[]) => ({
      limit: (n: number) => ({ toArray: async () => rows.slice(0, n).map((row) => ({ ...row, _distance: 0 })) }),
    }),
    query: () => ({ toArray: async () => [...rows] }),
    countRows: async () => rows.length,
  };
  const embed = vi.fn(async (_request: { model: string; input: string }) => ({ data: [{ embedding: [0.1, 0.2, 0.3] }] }));
  return { rows, table, embed };
});

vi.mock("@lancedb/lancedb", () => ({
  connect: async () => ({
    tableNames: async () => [],
    createTable: async () => doubles.table,
    openTable: async () => doubles.table,
    dropTable: async () => {},
  }),
}));

vi.mock("openai", () => ({
  default: class {
    embeddings = { create: doubles.embed };
  },
}));

vi.mock("./fingerprint.js", () => ({
  lancedbFingerprint: () => "fingerprint",
  readStoredFingerprint: async () => "fingerprint",
  writeStoredFingerprint: async () => {},
  storeIsStale: () => false,
  reembedRows: async (rows: unknown[]) => rows,
}));

type RegisteredTool = {
  name: string;
  parameters: { properties: Record<string, unknown>; required?: string[] };
  execute: (callId: string, params: Record<string, unknown>) => Promise<{
    content: Array<{ type: string; text: string }>;
    details: Record<string, unknown>;
    isError?: boolean;
  }>;
};

async function registerPlugin(): Promise<Map<string, RegisteredTool>> {
  const { default: memoryPlugin } = await import("./index.js");
  const tools = new Map<string, RegisteredTool>();
  const api = {
    id: "memory-lancedb",
    name: "Memory (LanceDB)",
    source: "test",
    config: {},
    pluginConfig: {
      embedding: { apiKey: "sk-test", model: "text-embedding-3-small" },
      dbPath: "/tmp/memory-lancedb-contract-test",
      autoCapture: false,
      autoRecall: false,
    },
    runtime: {},
    logger: { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} },
    registerTool: (tool: RegisteredTool, opts: { name: string }) => tools.set(opts.name, tool),
    registerCli: () => {},
    registerService: () => {},
    on: () => {},
    resolvePath: (p: string) => p,
  };
  // oxlint-disable-next-line typescript/no-explicit-any
  memoryPlugin.register(api as any);
  return tools;
}

function tool(tools: Map<string, RegisteredTool>, name: string): RegisteredTool {
  const found = tools.get(name);
  expect(found, `${name} is registered`).toBeDefined();
  return found!;
}

describe("memory-lancedb tools on the memory tool contract (no live services)", () => {
  beforeEach(() => {
    doubles.rows.length = 0;
    doubles.table.add.mockClear();
    doubles.table.delete.mockClear();
    doubles.embed.mockReset();
    doubles.embed.mockResolvedValue({ data: [{ embedding: [0.1, 0.2, 0.3] }] });
  });

  it("registers the three contract tool names with the contract's schema keys", async () => {
    const tools = await registerPlugin();
    expect([...tools.keys()]).toEqual(["memory_recall", "memory_remember", "memory_forget"]);
    expect(Object.keys(tool(tools, "memory_recall").parameters.properties)).toEqual(["query", "limit"]);
    expect(tool(tools, "memory_recall").parameters.required).toEqual(["query"]);
    expect(Object.keys(tool(tools, "memory_remember").parameters.properties)).toEqual(["content", "importance", "category"]);
    expect(tool(tools, "memory_remember").parameters.required).toEqual(["content"]);
    expect(Object.keys(tool(tools, "memory_forget").parameters.properties)).toEqual(["key"]);
    expect(tool(tools, "memory_forget").parameters.required).toEqual(["key"]);
  });

  it("regression: text and memoryId are rejected with the rename message, as a failure the runtime detects", async () => {
    const tools = await registerPlugin();
    const remembered = await tool(tools, "memory_remember").execute("c1", { text: "The user prefers dark mode" });
    expect(remembered.content).toEqual([{ type: "text", text: "memory_remember failed: text was renamed to content in memory tool contract v2." }]);
    expect(isToolResultError(remembered)).toBe(true);
    const forgot = await tool(tools, "memory_forget").execute("c2", { memoryId: "00000000-0000-0000-0000-000000000000" });
    expect(forgot.content).toEqual([{ type: "text", text: "memory_forget failed: memoryId was renamed to key in memory tool contract v2." }]);
    expect(isToolResultError(forgot)).toBe(true);
    expect(doubles.table.add).not.toHaveBeenCalled();
    expect(doubles.table.delete).not.toHaveBeenCalled();
  });

  it("regression: memory_forget rejects the pre-contract search query instead of deleting by similarity", async () => {
    const tools = await registerPlugin();
    const result = await tool(tools, "memory_forget").execute("c1", { query: "dark mode" });
    expect(result.content[0]?.text).toMatch(/^memory_forget failed: query is not supported here: /);
    expect(isToolResultError(result)).toBe(true);
    expect(doubles.table.delete).not.toHaveBeenCalled();
  });

  it("regression: an omitted importance stores the contract default 0.5 and answers `Remembered \"<id>\".` with details.id", async () => {
    const tools = await registerPlugin();
    const result = await tool(tools, "memory_remember").execute("c1", { content: "The user prefers dark mode", category: "preference" });
    expect(doubles.table.add).toHaveBeenCalledTimes(1);
    const stored = doubles.rows[0]!;
    expect(stored.importance).toBe(0.5);
    expect(stored.text).toBe("The user prefers dark mode");
    expect(result.details).toMatchObject({ action: "created", id: stored.id });
    expect(result.content).toEqual([{ type: "text", text: `Remembered "${stored.id}".` }]);
    expect(isToolResultError(result)).toBe(false);
  });

  it("regression: memory_recall renders each hit through the contract's `• <id> score=…` line", async () => {
    const tools = await registerPlugin();
    await tool(tools, "memory_remember").execute("c1", { content: "The user prefers dark mode", category: "preference" });
    const id = doubles.rows[0]!.id;
    const recalled = await tool(tools, "memory_recall").execute("c2", { query: "dark mode", limit: 5 });
    expect(recalled.content[0]?.text).toContain(`• ${id} score=1.000\n  [preference] The user prefers dark mode`);
  });

  it("regression: memory_forget by key answers `Forgot \"<id>\".`", async () => {
    const tools = await registerPlugin();
    const id = "0f8fad5b-d9cb-469f-a165-70867728950e";
    const result = await tool(tools, "memory_forget").execute("c1", { key: id });
    expect(result.content).toEqual([{ type: "text", text: `Forgot "${id}".` }]);
    expect(doubles.table.delete).toHaveBeenCalledWith(`id = '${id}'`);
  });

  it("regression: an embeddings failure is an error result the runtime detects, not a thrown call", async () => {
    const tools = await registerPlugin();
    doubles.embed.mockRejectedValueOnce(new Error("embeddings down"));
    const result = await tool(tools, "memory_recall").execute("c1", { query: "dark mode" });
    expect(result.content).toEqual([{ type: "text", text: "memory_recall failed: embeddings down" }]);
    expect(result.details).toEqual({ status: "error", error: "embeddings down" });
    expect(isToolResultError(result)).toBe(true);
  });
});
