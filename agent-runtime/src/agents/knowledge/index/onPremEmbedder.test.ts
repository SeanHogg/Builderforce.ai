import { afterEach, describe, expect, it } from "vitest";
import type { BfiTextEmbedder } from "@builderforce/agent-tools/knowledge-index.js";
import { EMBEDDER_CHAIN } from "@seanhogg/builderforce-memory/knowledge";
import { configureOnPremEmbedder, onPremEmbedder } from "./onPremEmbedder.js";

const link = EMBEDDER_CHAIN[0]!;

const engine: BfiTextEmbedder = {
  embed: async (texts) => ({
    vectors: texts.map(() => new Float32Array(4)),
    dimensions: 4,
    pooling: link.pooling,
    normalised: link.normalised,
    revision: link.revision,
  }),
};

afterEach(() => configureOnPremEmbedder(undefined));

describe("on-prem embedder — the declared chain on the agent-runtime surface", () => {
  it("regression: with no host-registered engine there is no embedder (the Evermind, Ollama and BGE defaults are gone)", async () => {
    expect(await onPremEmbedder()).toBeUndefined();
  });

  it("is the declared Bonsai link once a host registers its engine and the model file is cached", async () => {
    let task: (() => Promise<void>) | undefined;
    configureOnPremEmbedder({ engine, stamp: () => "/home/.builderforce/desktop/models/bonsai.gguf@1", idle: (t) => { task = t; } });
    // Cold until the idle load lands: a request never waits on a model load.
    expect(await onPremEmbedder()).toBeUndefined();
    await task?.();
    const port = await onPremEmbedder();
    expect(port?.dims).toBe(4);
    expect(port?.fingerprint).toBe(`emb1|${link.vendor}|${link.model}|${link.revision}|4|${link.pooling}|l2`);
  });

  it("no cached model file ⇒ no embedder", async () => {
    configureOnPremEmbedder({ engine, stamp: () => undefined });
    expect(await onPremEmbedder()).toBeUndefined();
  });
});
