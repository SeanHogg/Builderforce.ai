import { describe, expect, it, vi } from "vitest";
import type { BfiTextEmbedder } from "@builderforce/agent-tools/knowledge-index";
import { formatLocalModelRef, localCatalogModel } from "@seanhogg/builderforce-local-inference";
import { EMBEDDER_CHAIN, parseEmbeddingFingerprint } from "@seanhogg/builderforce-memory/knowledge";
import { configureEditorEmbedder, editorEmbedder } from "./embedderPort";

const link = EMBEDDER_CHAIN[0]!;

/** A fake `bfi` embedder at `dimensions`, naming the declared recipe. */
function engine(dimensions = 4): BfiTextEmbedder {
  return {
    embed: vi.fn(async (texts: readonly string[]) => ({
      vectors: texts.map(() => new Float32Array(dimensions)),
      dimensions,
      pooling: link.pooling,
      normalised: link.normalised,
      revision: link.revision,
    })),
  };
}

describe("editor embedder — the declared chain on the vscode surface", () => {
  it("has no embedder before activation, and none without a native engine", async () => {
    configureEditorEmbedder({ engine: () => null, stamp: () => "/m.gguf@1" });
    expect(await editorEmbedder()).toBeUndefined();
  });

  it("has none while the model file is not cached", async () => {
    configureEditorEmbedder({ engine: () => engine(), stamp: () => undefined });
    expect(await editorEmbedder()).toBeUndefined();
  });

  it("reads cold until the idle load lands — never loading on the request — then warm, fingerprinted by the recipe", async () => {
    const embedder = engine(6);
    configureEditorEmbedder({ engine: () => embedder, stamp: () => "/models/bonsai.gguf@1" });
    expect(await editorEmbedder()).toBeUndefined();
    expect(embedder.embed).not.toHaveBeenCalled();
    // The idle scheduler is the index's own debounce; wait for the load it ran.
    await vi.waitFor(async () => {
      const port = await editorEmbedder();
      expect(port?.dims).toBe(6);
      expect(parseEmbeddingFingerprint(port?.fingerprint)).toMatchObject({ vendor: link.vendor, model: link.model, dimension: 6, pooling: "last-token", normalised: true });
    }, { timeout: 5000 });
  });

  it("the declared model is a bfi GGUF row of the local-inference catalog — one id, two catalogs held together", () => {
    const row = localCatalogModel(formatLocalModelRef("bfi", link.model));
    expect(row).toMatchObject({ runtime: "bfi", model: link.model, format: "gguf" });
    expect(row?.source.kind).toBe("hf-file");
    // The packed weights the engine loads: Bonsai 4B's GGUF is ~0.57 GB, held out of any 32-bit-only host.
    expect(row?.bytes).toBeGreaterThan(500_000_000);
  });

  it("regression: the Evermind and Ollama sources are gone — the model id is the declared one only", () => {
    expect(EMBEDDER_CHAIN.map((l) => l.id)).toEqual(["bonsai", "cloud-failover"]);
    expect(EMBEDDER_CHAIN.filter((l) => l.surfaces.includes("vscode")).map((l) => l.model)).toEqual([link.model]);
  });
});
