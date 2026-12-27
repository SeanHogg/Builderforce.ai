import { describe, expect, it } from "vitest";
import { defaultEmbedderLink, generalEmbedderLink } from "@builderforce/agent-tools/knowledge-index.js";
import { declaredEmbedderFingerprint } from "@seanhogg/builderforce-memory/knowledge";
import { memoryEmbeddingFingerprint, memoryIndexFingerprintStale } from "./embedding-fingerprint.js";

const openai = { id: "openai", model: "text-embedding-3-small" };

describe("memory embedding fingerprint", () => {
  it("a hosted provider's fingerprint is its chain link's", () => {
    expect(memoryEmbeddingFingerprint(openai, 1536)).toBe("emb1|openai|text-embedding-3-small|r1|1536|vendor|raw");
  });

  it("a user-supplied local GGUF names the model path the user chose", () => {
    expect(memoryEmbeddingFingerprint({ id: "local", model: "hf:org/repo/m.gguf" }, 768)).toMatch(/^emb1\|local\|/);
  });

  it("regression: provider local on the chain's own model is the declared Bonsai fingerprint", () => {
    const link = generalEmbedderLink();
    expect(memoryEmbeddingFingerprint({ id: "local", model: link.model }, 2560)).toBe(declaredEmbedderFingerprint(link, 2560));
  });

  it("regression: the selected native default uses its own declared width and recipe", () => {
    const link = defaultEmbedderLink();
    const width = link.dimension ?? 2560;
    const provider = { id: "local", model: link.model, revision: link.revision };
    expect(memoryEmbeddingFingerprint(provider, width)).toBe(declaredEmbedderFingerprint(link, width));
  });

  it("regression: an index with no recorded fingerprint is stale and re-embeds", () => {
    expect(memoryIndexFingerprintStale(undefined, openai, 1536)).toBe(true);
  });

  it("regression: a changed provider, model or width is stale; the same one is current", () => {
    const stored = memoryEmbeddingFingerprint(openai, 1536);
    expect(memoryIndexFingerprintStale(stored, openai, 1536)).toBe(false);
    expect(memoryIndexFingerprintStale(stored, { id: "openai", model: "text-embedding-3-large" }, 1536)).toBe(true);
    expect(memoryIndexFingerprintStale(stored, { id: "voyage", model: "voyage-4-large" }, 1536)).toBe(true);
    expect(memoryIndexFingerprintStale(stored, openai, 3072)).toBe(true);
  });

  it("exact + lexical only (no provider or no measured width) has nothing to compare", () => {
    expect(memoryIndexFingerprintStale(undefined, null, 1536)).toBe(false);
    expect(memoryIndexFingerprintStale(undefined, openai, undefined)).toBe(false);
  });
});
