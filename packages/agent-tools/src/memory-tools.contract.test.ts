/**
 * MEM-G117: the core memory tools take the ONE memory tool contract (v2) — `limit`, `ttlMs` (milliseconds) —
 * reject the old names, and report a failure as `isError` with `<tool> failed: <message>`.
 */
import { describe, expect, it, vi } from "vitest";
import type { MemoryCapability } from "./capabilities.js";
import { memoryForgetTool, memoryRecallTool, memoryRememberTool } from "./core-tools.js";
import type { ToolContext } from "./tool.js";

function ctxOver(memory: Partial<MemoryCapability>): ToolContext {
  return { caps: { capabilities: new Set(["memory"]), memory } } as unknown as ToolContext;
}

describe("memory tools on the shared contract", () => {
  it("builds each schema from the shared table: camelCase, no topK / ttl_days", () => {
    const recall = memoryRecallTool.schema.function.parameters;
    expect(Object.keys(recall.properties ?? {})).toEqual(["query", "limit"]);
    const remember = memoryRememberTool.schema.function.parameters;
    expect(Object.keys(remember.properties ?? {})).toEqual(["key", "content", "tags", "importance", "ttlMs", "scope"]);
    expect(Object.keys(memoryForgetTool.schema.function.parameters.properties ?? {})).toEqual(["key"]);
  });

  it("regression: memory_recall rejects topK and k, naming limit, and fails as isError", async () => {
    const recall = vi.fn();
    for (const old of ["topK", "k"]) {
      const result = await memoryRecallTool.execute({ query: "q", [old]: 3 }, ctxOver({ recall }));
      expect(result.isError).toBe(true);
      expect(result.content).toEqual([{ type: "text", text: expect.stringMatching(new RegExp(`^memory_recall failed: ${old} was renamed to limit`)) }]);
      expect(result.data).toMatchObject({ ok: false });
    }
    expect(recall).not.toHaveBeenCalled();
  });

  it("regression: memory_remember takes ttlMs in milliseconds and hands the capability the same span in days", async () => {
    const remember = vi.fn(async (key: string) => ({ ok: true, key }));
    const result = await memoryRememberTool.execute({ key: "k", content: "c", ttlMs: 2 * 86_400_000 }, ctxOver({ remember }));
    expect(result.isError).toBeUndefined();
    expect(remember).toHaveBeenCalledWith("k", "c", expect.objectContaining({ ttlDays: 2 }));
  });

  it("regression: memory_remember rejects ttl_days, naming ttlMs and the conversion", async () => {
    const remember = vi.fn();
    const result = await memoryRememberTool.execute({ key: "k", content: "c", ttl_days: 2 }, ctxOver({ remember }));
    expect(result.isError).toBe(true);
    expect(result.content?.[0]).toMatchObject({ type: "text", text: expect.stringMatching(/^memory_remember failed: ttl_days was renamed to ttlMs.*86400000/) });
    expect(remember).not.toHaveBeenCalled();
  });

  it("regression: a capability failure is isError with `<tool> failed: <message>`, and data keeps ok:false", async () => {
    const forget = vi.fn(async () => ({ ok: false, error: "store down" }));
    const result = await memoryForgetTool.execute({ key: "k" }, ctxOver({ forget }));
    expect(result.isError).toBe(true);
    expect(result.content).toEqual([{ type: "text", text: "memory_forget failed: store down" }]);
    expect(result.data).toMatchObject({ ok: false, error: "store down" });
  });

  it("keeps the success shape: structured data, no isError", async () => {
    const recall = vi.fn(async (query: string) => ({ ok: true, query, entries: [{ key: "a", content: "b" }] }));
    const result = await memoryRecallTool.execute({ query: "q", limit: 2 }, ctxOver({ recall }));
    expect(result.isError).toBeUndefined();
    expect(result.data).toMatchObject({ ok: true, entries: [{ key: "a", content: "b" }] });
    expect(recall).toHaveBeenCalledWith("q", 2);
  });
});
