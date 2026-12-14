import { expect, it, vi } from "vitest";
import type { KnowledgeGraph } from "@seanhogg/builderforce-memory/knowledge";
const engine = vi.hoisted(() => ({
    digest: vi.fn(() => "digest"), similarPairs: vi.fn(() => []), search: vi.fn(async () => []),
    upsert: vi.fn(async () => undefined), size: () => 0,
}));
vi.mock("@seanhogg/builderforce-memory/knowledge", async original => ({
    ...await original<typeof import("@seanhogg/builderforce-memory/knowledge")>(),
    createKnowledgeIndex: () => engine,
}));
import { createHostKnowledgeIndex } from "./hostIndex.js";

it("regression: scan findings cache pairs across reads and invalidate on writes without hashing the full index", async () => {
    const host = createHostKnowledgeIndex({ rootId: "r", idle: () => {} });
    await host.search("ready");
    host.nearDuplicates();
    host.nearDuplicates();
    expect(engine.similarPairs).toHaveBeenCalledTimes(1);
    await host.upsertFromGraph({ nodes: [], edges: [] } as unknown as KnowledgeGraph);
    host.nearDuplicates();
    expect(engine.similarPairs).toHaveBeenCalledTimes(2);
    expect(engine.digest).not.toHaveBeenCalled();
});
