/** OWN-G035: `provider: "local"` carries its engine's own revision, and says separately whether that engine can embed. */
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  configureHostEmbedder,
  defaultEmbedderLink,
  type HostEmbedderConfig,
} from "@builderforce/agent-tools/knowledge-index.js";
import { createEmbeddingProvider } from "./embeddings.js";
import type { EmbeddingEngine } from "./embedding-revision.js";

const link = defaultEmbedderLink();

/** The host as `installOnPremEmbedder` configures it, over an engine that embeds (or not) under `revision`. */
async function localEngine(config: Partial<HostEmbedderConfig>, canEmbed = true) {
  const reports: string[] = [];
  let load: (() => Promise<void>) | undefined;
  configureHostEmbedder({
    engine: () => ({
      embed: async (texts) => {
        if (!canEmbed) throw new Error("webgpu_cannot_embed");
        return {
          vectors: texts.map(() => new Float32Array(link.dimension ?? 4)),
          dimensions: link.dimension ?? 4,
          pooling: link.pooling,
          normalised: link.normalised,
          revision: link.revision,
        };
      },
    }),
    stamp: () => "/m.gguf@1",
    report: (e) => reports.push((e as Error).message),
    idle: (task) => {
      load = task;
    },
    ...config,
  });
  const { provider } = await createEmbeddingProvider({
    config: {} as never,
    provider: "local",
    model: "",
    fallback: "none",
  });
  return { engine: provider!.engine as EmbeddingEngine, reports, load: () => load?.() };
}

afterEach(() => configureHostEmbedder(undefined));

describe("the local provider's engine", () => {
  it("regression: states the engine's revision before its model is loaded", async () => {
    const { engine, load } = await localEngine({ revision: async () => link.revision });
    expect(await engine.revision()).toBe(link.revision);
    expect(await engine.warm()).toBe(false);
    await load();
    expect(await engine.warm()).toBe(true);
  });

  it("regression: a stated revision never makes an engine that cannot embed available", async () => {
    const { engine, load } = await localEngine({ revision: async () => link.revision }, false);
    await engine.warm();
    await load();
    expect(await engine.revision()).toBe(link.revision);
    expect(await engine.warm()).toBe(false);
  });

  it("regression: no addon leaves the revision unknown, never r1", async () => {
    const { engine } = await localEngine({ engine: () => null, revision: async () => undefined });
    expect(await engine.revision()).toBeUndefined();
    expect(await engine.warm()).toBe(false);
  });

  it("a refused recipe is reported once and reads as unknown", async () => {
    const { engine, reports } = await localEngine({
      revision: async () => {
        throw new Error("revision r3");
      },
    });
    expect(await engine.revision()).toBeUndefined();
    expect(await engine.revision()).toBeUndefined();
    expect(reports.filter((r) => /^embedder_recipe_refused: revision r3/.test(r))).toHaveLength(1);
  });
});
