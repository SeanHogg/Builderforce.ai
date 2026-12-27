/** OWN-G035: which revision and key a memory sync works under, and the label its vectors get. */
import { describe, expect, it, vi } from "vitest";
import { generalEmbedderLink } from "@builderforce/agent-tools/knowledge-index.js";
import { memoryEmbeddingFingerprint, memoryIndexFingerprintStale } from "./embedding-fingerprint.js";
import { queryComparable, settleEmbeddingRevision, UNKNOWN_REVISION } from "./embedding-revision.js";

// The accepted list, whether or not the installed memory package declares it yet.
vi.mock("@seanhogg/builderforce-memory/knowledge", async (original) => {
  const real = await original<typeof import("@seanhogg/builderforce-memory/knowledge")>();
  return { ...real, EMBEDDER_CHAIN: real.EMBEDDER_CHAIN.map((link) =>
    link.id === "bonsai" ? { ...link, acceptedRevisions: ["r1", "r2"] } : link) };
});

const keyFor = (revision?: string): string => `key:${revision ?? "none"}`;
const engine = (revision: string | undefined, warm = true) => ({
  revision: async () => revision,
  warm: async () => warm,
});

describe("the revision a memory sync works under", () => {
  it("a provider without an engine here keeps its key", async () => {
    expect(await settleEmbeddingRevision(undefined, keyFor, "key:none")).toEqual({
      revision: undefined,
      providerKey: "key:none",
      held: false,
    });
  });

  it("is the one the engine states", async () => {
    const settled = { revision: "r1", providerKey: "key:r1", held: false };
    expect(await settleEmbeddingRevision(engine("r1"), keyFor, undefined)).toEqual(settled);
    expect(await settleEmbeddingRevision(engine("r1", false), keyFor, "key:r1")).toEqual(settled);
  });

  it("regression: an unknown revision keeps the stored index under its own key, and else shares no known key", async () => {
    expect(await settleEmbeddingRevision(engine(undefined, false), keyFor, "key:r1")).toEqual({
      revision: "r1",
      providerKey: "key:r1",
      held: true,
    });
    expect(await settleEmbeddingRevision(engine(undefined, false), keyFor, undefined)).toEqual({
      revision: UNKNOWN_REVISION,
      providerKey: `key:${UNKNOWN_REVISION}`,
      held: true,
    });
  });

  it("regression: a newer revision's index is kept from an older engine; an older one's is replaced", async () => {
    expect(await settleEmbeddingRevision(engine("r1"), keyFor, "key:r2")).toEqual({
      revision: "r2",
      providerKey: "key:r2",
      held: true,
    });
    expect(await settleEmbeddingRevision(engine("r2"), keyFor, "key:r1")).toEqual({
      revision: "r2",
      providerKey: "key:r2",
      held: false,
    });
  });

  it("regression: a query is compared only with vectors of its own revision", async () => {
    expect(await queryComparable(undefined, keyFor, "key:none")).toBe(true);
    expect(await queryComparable(engine("r2"), keyFor, undefined)).toBe(true);
    expect(await queryComparable(engine("r1"), keyFor, "key:r1")).toBe(true);
    expect(await queryComparable(engine("r2"), keyFor, "key:r1")).toBe(false);
    expect(await queryComparable(engine(undefined), keyFor, "key:r1")).toBe(false);
  });
});

describe("the label of a memory index", () => {
  it("regression: Bonsai and a user's GGUF carry the engine's revision; a hosted provider's label does not change", () => {
    const bonsai = { id: "local", model: generalEmbedderLink().model };
    const mine = { id: "local", model: "/models/mine.gguf" };
    for (const provider of [bonsai, mine]) {
      const r1 = memoryEmbeddingFingerprint({ ...provider, revision: "r1" }, 2560);
      expect(r1).toBe(memoryEmbeddingFingerprint(provider, 2560));
      expect(memoryEmbeddingFingerprint({ ...provider, revision: "r2" }, 2560)).toBe(r1.replace("|r1|", "|r2|"));
      expect(memoryIndexFingerprintStale(r1, { ...provider, revision: "r2" }, 2560)).toBe(true);
    }
    expect(memoryEmbeddingFingerprint({ id: "openai", model: "text-embedding-3-small" }, 1536)).toContain("|r1|");
  });
});
