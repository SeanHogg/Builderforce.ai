import { createMemoryLocalFirstStore, newLocalRecord, PROJECT_MEMORY_FACT_KIND, projectMemoryFactId } from "@builderforce/local-first";
import { describe, expect, it } from "vitest";
import { createProjectMemoryMcpTools } from "./projectMemoryMcp";

const destination = { kind: "bound", platformInstance: "https://example.test", tenantId: "7", projectId: "41" } as const;

describe("Workspace Memory MCP", () => {
  it("runs the shared memory tools against the project journal, including explicit tombstones", async () => {
    const store = createMemoryLocalFirstStore();
    const tools = createProjectMemoryMcpTools({ store, deviceId: "device", activeProject: () => destination, mayWrite: async () => true });
    const tool = (legacyName: string) => tools.find((candidate) => candidate.legacyName === legacyName)!;
    const args = { projectId: 41, key: "build", content: "The project compiles a signed artifact." };
    expect(await tool("memory_remember").run(args)).toBe('Remembered "build".');
    expect(await tool("memory_recall").run({ projectId: 41, query: "artifact" })).toEqual(expect.stringContaining(args.content));
    expect(await tool("memory_get").run({ projectId: 41, key: "build" })).toEqual(expect.stringContaining(args.content));
    await tool("memory_forget").run({ projectId: 41, key: "build" });
    expect(await store.read((tx) => tx.pending(destination))).toMatchObject([
      { entityType: PROJECT_MEMORY_FACT_KIND, operation: "import", destination, payload: { key: "build", statement: args.content } },
      { entityType: PROJECT_MEMORY_FACT_KIND, operation: "delete", destination, payload: { key: "build" } },
    ]);
    expect(await tool("memory_get").run({ projectId: 41, key: "build" })).toEqual(expect.stringContaining("No memory found"));
  });

  it("checks the explicitly named project and rechecks a write after resolving the manager role", async () => {
    const store = createMemoryLocalFirstStore();
    let projectId = "41";
    const tools = createProjectMemoryMcpTools({
      store, deviceId: "device", activeProject: () => ({ ...destination, projectId }),
      mayWrite: async () => { projectId = "42"; return true; },
    });
    const remember = tools.find((tool) => tool.legacyName === "memory_remember")!;
    await expect(remember.run({ projectId: 40, key: "build", content: "Private" })).rejects.toThrow("Select the requested project");
    await expect(remember.run({ projectId: 41, key: "build", content: "Private" })).rejects.toThrow("active workspace manager");
    expect(await store.read((tx) => tx.pending())).toEqual([]);
  });

  it("reads the pulled projection and hides an expired fact before receiving its tombstone", async () => {
    const store = createMemoryLocalFirstStore();
    await store.transact(async (tx) => {
      for (const key of ["expired", "live"]) {
        await tx.put(newLocalRecord({
          id: projectMemoryFactId(destination, key), entityType: PROJECT_MEMORY_FACT_KIND, destination, deviceId: "cloud",
          payload: {
            kind: PROJECT_MEMORY_FACT_KIND, key, statement: "A build uses a signed artifact.",
            ...(key === "expired" ? { expiresAt: new Date(Date.now() - 1000).toISOString() } : {}),
          },
        }));
      }
    });
    const tools = createProjectMemoryMcpTools({ store, deviceId: "device", activeProject: () => destination, mayWrite: async () => false });
    const get = tools.find((tool) => tool.legacyName === "memory_get")!;
    expect(await get.run({ projectId: 41, key: "live" })).toEqual(expect.stringContaining("signed artifact"));
    expect(await get.run({ projectId: 41, key: "expired" })).toEqual(expect.stringContaining("No memory found"));
  });
});
