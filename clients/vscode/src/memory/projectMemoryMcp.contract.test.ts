import { createMemoryLocalFirstStore } from "@builderforce/local-first";
import { describe, expect, it } from "vitest";
import { createProjectMemoryMcpTools } from "./projectMemoryMcp";

const destination = { kind: "bound", platformInstance: "https://example.test", tenantId: "7", projectId: "41" } as const;

/** Every name the memory contract renamed, and every parameter this adapter cannot honour. */
const NEVER_ADVERTISED = ["topK", "k", "ttl_days", "text", "memoryId", "scope", "tags", "importance", "ttlMs"];

describe("Workspace Memory MCP on the memory tool contract (MEM-G117)", () => {
  it("regression: re-advertises no renamed or unsupported memory parameter", () => {
    const tools = createProjectMemoryMcpTools({
      store: createMemoryLocalFirstStore(), deviceId: "device", activeProject: () => destination, mayWrite: async () => true,
    });
    expect(tools.map((tool) => tool.legacyName).sort()).toEqual(["memory_forget", "memory_get", "memory_recall", "memory_remember"]);
    for (const tool of tools) {
      const properties = Object.keys((tool.inputSchema as { properties?: Record<string, unknown> }).properties ?? {});
      for (const name of NEVER_ADVERTISED) expect(properties, `${tool.legacyName} advertises ${name}`).not.toContain(name);
    }
    const remember = tools.find((tool) => tool.legacyName === "memory_remember")!;
    expect(Object.keys((remember.inputSchema as { properties: Record<string, unknown> }).properties)).toEqual(["key", "content", "projectId"]);
  });

  it("regression: a renamed parameter reaches the shared handler and fails with the contract's text", async () => {
    const tools = createProjectMemoryMcpTools({
      store: createMemoryLocalFirstStore(), deviceId: "device", activeProject: () => destination, mayWrite: async () => true,
    });
    const recall = tools.find((tool) => tool.legacyName === "memory_recall")!;
    await expect(recall.run({ projectId: 41, query: "artifact", topK: 3 })).rejects.toThrow(
      "memory_recall failed: topK was renamed to limit in memory tool contract v2.",
    );
  });
});
