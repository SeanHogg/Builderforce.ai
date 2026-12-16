import { describe, expect, it } from "vitest";
import type { ModelRequest, ModelTransport } from "@builderforce/agent-run";
import { createBenchModel } from "./cassette.js";
import { memoryCassetteStore } from "./cassetteStore.js";
import type { BrainStreamOptions, BrainStreamResult } from "./contract.js";

const ask: ModelRequest = { messages: [{ role: "user", content: "go" }] };
const answering = (model?: string): ModelTransport => ({ complete: async () => ({ content: "live", ...(model ? { model } : {}) }) });

describe("record mode holds the wire to the pin", () => {
  it("regression: an answer from another model fails the recording, naming both models, and records nothing", async () => {
    const store = memoryCassetteStore();
    const model = createBenchModel({ mode: "record", promptId: "p", surface: "cloud", store, pin: "pinned-a" });
    await expect(model.decorateTransport(answering("swapped-b")).complete(ask)).rejects.toThrow(/pinned to 'pinned-a'.*answered by 'swapped-b'/);
    expect(store.entries()).toEqual([]);
  });

  it("regression: an answer that names no model cannot prove the pin and fails too", async () => {
    const store = memoryCassetteStore();
    const model = createBenchModel({ mode: "record", promptId: "p", surface: "cloud", store, pin: "pinned-a" });
    await expect(model.decorateTransport(answering()).complete(ask)).rejects.toThrow(/pinned to 'pinned-a'.*an unnamed model/);
    expect(store.entries()).toEqual([]);
  });

  it("regression: the Brain stream path is held to the pin as well", async () => {
    const store = memoryCassetteStore();
    const inner = async (_opts: BrainStreamOptions): Promise<BrainStreamResult> => ({ text: "ok", toolCalls: [], finishReason: "stop", resolvedModel: "other" });
    const stream = createBenchModel({ mode: "record", promptId: "p", surface: "vscode", store, pin: "pinned-a" }).decorateStream(inner);
    await expect(stream({})).rejects.toThrow(/'pinned-a'.*'other'/);
    expect(store.entries()).toEqual([]);
  });

  it("records the pinned model's answer", async () => {
    const store = memoryCassetteStore();
    await createBenchModel({ mode: "record", promptId: "p", surface: "cloud", store, pin: "pinned-a" }).decorateTransport(answering("pinned-a")).complete(ask);
    expect(store.entries().map((e) => e.response.model)).toEqual(["pinned-a"]);
  });

  it("live mode is not a recording: it reports whatever model answered", async () => {
    const out = await createBenchModel({ mode: "live", promptId: "p", surface: "cloud", store: memoryCassetteStore(), pin: "pinned-a" }).decorateTransport(answering("other")).complete(ask);
    expect(out.model).toBe("other");
  });
});
