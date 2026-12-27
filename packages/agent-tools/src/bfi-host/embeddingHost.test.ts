import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import * as path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { formatLocalModelRef, localCatalogModel } from "@seanhogg/builderforce-local-inference";
import { QWEN3_EMBEDDING } from "@seanhogg/builderforce-memory/knowledge";
import type { BfiTextEmbedder } from "../knowledge/index/bonsaiEmbedder.js";
import { createEmbeddingHost } from "./embeddingHost.js";

const link = QWEN3_EMBEDDING;
const dirs: string[] = [];
const tempDir = (): string => {
  const dir = mkdtempSync(path.join(tmpdir(), "bf-embed-host-"));
  dirs.push(dir);
  return dir;
};
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

const store = { status: async () => "ready" as const, open: async () => { throw new Error("unused"); } };

function fakeEmbedder() {
  const embedder: BfiTextEmbedder & { dispose(): void } = { embed: vi.fn(), dispose: vi.fn() };
  return embedder;
}

describe("createEmbeddingHost", () => {
  it("regression: a user-supplied GGUF keeps the general recipe and never requests Qwen weights", () => {
    const createEmbedder = vi.fn((_options: { model: string }) => fakeEmbedder());
    const host = createEmbeddingHost({ native: () => ({}), store, modelDir: tempDir(), modelFile: "/custom.gguf", createEmbedder });
    host.embedder();
    expect(createEmbedder.mock.calls[0]![0].model).toBe("bonsai-4b-q1_0");
  });

  it("has no embedder where the host has no native engine, and never builds one", () => {
    const createEmbedder = vi.fn();
    const host = createEmbeddingHost({ native: () => null, store, modelDir: tempDir(), createEmbedder });
    expect(host.embedder()).toBeNull();
    expect(createEmbedder).not.toHaveBeenCalled();
  });

  it("builds ONE embedder over the native module, naming the declared chain's model", async () => {
    const module = { BfiEngine: class {} };
    const embedder = fakeEmbedder();
    const createEmbedder = vi.fn((_options: { model: string; loadBfi: () => Promise<unknown> }) => embedder);
    const host = createEmbeddingHost({ native: () => module, store, modelDir: tempDir(), createEmbedder });
    expect(host.embedder()).toBe(embedder);
    expect(host.embedder()).toBe(embedder);
    expect(createEmbedder).toHaveBeenCalledTimes(1);
    const options = createEmbedder.mock.calls[0]![0] as { model: string; loadBfi: () => Promise<unknown> };
    expect(options.model).toBe(link.model);
    expect(await options.loadBfi()).toBe(module);
  });

  it("the stamp is the model file's, undefined until it is cached", () => {
    const dir = tempDir();
    const host = createEmbeddingHost({ native: () => null, store, modelDir: dir, createEmbedder: vi.fn() });
    expect(host.stamp()).toBeUndefined();
    const row = localCatalogModel(formatLocalModelRef("bfi", link.model));
    const file = row?.source.kind === "hf-file" ? row.source.file : "";
    expect(file).not.toBe("");
    writeFileSync(path.join(dir, file), "x");
    expect(host.stamp()).toMatch(/@\d+$/);
    expect(host.stamp()?.startsWith(path.join(dir, file))).toBe(true);
  });

  it("disposes the embedder, and builds a fresh one after", () => {
    const first = fakeEmbedder();
    const second = fakeEmbedder();
    const made = [first, second];
    const host = createEmbeddingHost({ native: () => ({}), store, modelDir: tempDir(), createEmbedder: () => made.shift()! });
    expect(host.embedder()).toBe(first);
    host.dispose();
    expect(first.dispose).toHaveBeenCalled();
    expect(host.embedder()).toBe(second);
  });
});
