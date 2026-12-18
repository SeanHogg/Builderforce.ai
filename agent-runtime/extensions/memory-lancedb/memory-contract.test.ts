import { memoryArgsError } from "@seanhogg/builderforce-memory/tool-contract";
import { describe, expect, it } from "vitest";
import { isToolResultError } from "../../src/agents/embedded-subscribe.tools.js";
import {
  LANCEDB_UNSUPPORTED_FORGET,
  LANCEDB_UNSUPPORTED_REMEMBER,
  LANCEDB_UNSUPPORTED_REMEMBER_PARAMS,
  memoryToolFailure,
  withExtension,
} from "./memory-contract.js";

describe("memory-lancedb on the shared memory tool contract", () => {
  it("regression: text and memoryId are rejected through the contract's own renamed table, naming content and key", () => {
    expect(memoryArgsError("memory_remember", { text: "x" }, LANCEDB_UNSUPPORTED_REMEMBER)).toBe(
      "text was renamed to content in memory tool contract v2.",
    );
    expect(memoryArgsError("memory_forget", { memoryId: "x" }, LANCEDB_UNSUPPORTED_FORGET)).toBe(
      "memoryId was renamed to key in memory tool contract v2.",
    );
    expect(memoryArgsError("memory_remember", { content: "x" }, LANCEDB_UNSUPPORTED_REMEMBER)).toBeNull();
  });

  it("regression: topK, k and ttl_days are rejected here too, with the same message as every other implementation", () => {
    expect(memoryArgsError("memory_recall", { query: "q", topK: 2 })).toMatch(/^topK was renamed to limit/);
    expect(memoryArgsError("memory_remember", { content: "c", ttl_days: 2 }, LANCEDB_UNSUPPORTED_REMEMBER)).toMatch(/^ttl_days was renamed to ttlMs/);
  });

  it("regression: a parameter the table cannot honour is rejected with its reason, not ignored", () => {
    for (const name of ["key", "tags", "ttlMs", "scope"]) {
      expect(memoryArgsError("memory_remember", { content: "c", [name]: "x" }, LANCEDB_UNSUPPORTED_REMEMBER)).toMatch(
        new RegExp(`^${name} is not supported here: `),
      );
    }
    expect(LANCEDB_UNSUPPORTED_REMEMBER_PARAMS).toEqual(["key", "tags", "ttlMs", "scope"]);
    expect(memoryArgsError("memory_remember", { content: "c", importance: 0.4 }, LANCEDB_UNSUPPORTED_REMEMBER)).toBeNull();
  });

  it("regression: memory_forget's pre-contract search `query` is rejected, saying to recall the id first", () => {
    expect(memoryArgsError("memory_forget", { query: "dark mode" }, LANCEDB_UNSUPPORTED_FORGET)).toMatch(
      /^query is not supported here: .*memory_recall/,
    );
    expect(memoryArgsError("memory_forget", { key: "id" }, LANCEDB_UNSUPPORTED_FORGET)).toBeNull();
  });

  it("regression: a failure is one `<tool> failed: <message>` text block with details.status error", () => {
    const failure = memoryToolFailure("memory_recall", new Error("embeddings down"));
    expect(failure.isError).toBe(true);
    expect(failure.details).toEqual({ status: "error", error: "embeddings down" });
    expect(failure.content).toEqual([{ type: "text", text: "memory_recall failed: embeddings down" }]);
    const block = memoryToolFailure("memory_forget", "key is required").content[0];
    expect(block?.type === "text" ? block.text : undefined).toBe("memory_forget failed: key is required");
  });

  it("regression: the runtime's tool-error detector treats memoryToolFailure as a failed call", () => {
    // The runtime ignores a top-level isError; it reads details.status (isToolResultError).
    expect(isToolResultError(memoryToolFailure("memory_recall", new Error("down")))).toBe(true);
    expect(isToolResultError(memoryToolFailure("memory_remember", "content is required"))).toBe(true);
    expect(isToolResultError({ content: [], details: { action: "created" } })).toBe(false);
  });

  it("adds the plugin's own parameter without touching the contract's", () => {
    const schema = withExtension({ properties: { content: { type: "string" } } }, { category: { type: "string" } });
    expect(Object.keys(schema.properties)).toEqual(["content", "category"]);
  });
});
