/** OWN-G035: the embedding host reads the addon's recipe revision from its support record. */
import { describe, expect, it, vi } from "vitest";
import { createEmbeddingHost } from "./embeddingHost.js";

const store = { status: async () => "ready" as const, open: async () => { throw new Error("unused"); } };
const hostOver = (native: object | null) =>
  createEmbeddingHost({ native: () => native, store, modelFile: "/custom.gguf", modelDir: "/none", createEmbedder: () => ({ embed: vi.fn(), dispose: vi.fn() }) });
const addon = (support: () => Promise<object>) => ({ BfiEngine: { support } });

describe("the revision an embedding host states", () => {
  it("regression: the upgraded native default requires its own r3 entry before loading", async () => {
    const recipe = (revision: string) => ({ revision, pooling: "last-token", normalised: true });
    const host = (revision?: string) => createEmbeddingHost({
      native: () => addon(async () => ({ embedding: recipe("r4"),
        embeddingModels: revision ? { "qwen3-embedding-0.6b": recipe(revision) } : {} })),
      store, modelDir: "/none", createEmbedder: vi.fn(),
    });
    await expect(host().revision()).rejects.toThrow(/does not state/);
    await expect(host("r3-web").revision()).rejects.toThrow(/r3-web/);
    expect(await host("r3").revision()).toBe("r3");
  });
  it("regression: caches native Bonsai r4 and rejects the browser sibling before any model loads", async () => {
    const says = (revision: string) => vi.fn(async () => ({ embedding: { revision, pooling: "last-token", normalised: true } }));
    const support = says("r4");
    const native = hostOver(addon(support));
    expect(await native.revision()).toBe("r4");
    expect(await native.revision()).toBe("r4");
    expect(support).toHaveBeenCalledTimes(1);
    await expect(hostOver(addon(says("r4-web"))).revision()).rejects.toThrow(/r4-web/);
  });

  it("regression: is unknown where the host has no addon", async () => {
    expect(await hostOver(null).revision()).toBeUndefined();
  });

  it("is r1 for an addon from before the field, and the stated one after it, asked for once", async () => {
    expect(await hostOver(addon(async () => ({ supported: false }))).revision()).toBe("r1");
    const support = vi.fn(async () => ({ embedding: { revision: "r1", pooling: "last-token", normalised: true } }));
    const host = hostOver(addon(support));
    expect(await host.revision()).toBe("r1");
    expect(await host.revision()).toBe("r1");
    expect(support).toHaveBeenCalledTimes(1);
  });

  it("refuses a revision no declaration lists, and passes a failed read on", async () => {
    await expect(hostOver(addon(async () => ({ embedding: { revision: "r99", pooling: "last-token", normalised: true } }))).revision()).rejects.toThrow(/r99/);
    await expect(hostOver(addon(async () => { throw new Error("support failed"); })).revision()).rejects.toThrow("support failed");
  });
});
