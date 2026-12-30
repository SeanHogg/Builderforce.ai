import { describe, expect, it, vi } from "vitest";
import { HOST_BFI_ACTIVITY } from "./protocol";
import { createWorkerActivity } from "./workerActivity";

/** The activity frames of the worker: the backend, and the experts of the model that answers. */
const loaded = { arch: "qwen3moe", contextTokens: 8192, vocab: 1, params: 1 };
const paged = { memory: "paged" as const, fileBytes: 40, budgetBytes: 10 };

describe("createWorkerActivity", () => {
  it("regression: a frame carries where the loaded model's experts are, on every turn it answers", () => {
    const post = vi.fn();
    const { onLoaded, onServing } = createWorkerActivity(true, post);
    onLoaded({ ...loaded, experts: paged });
    for (const backend of ["cpu", undefined, "cpu"] as const) onServing(backend);
    const serving = { type: HOST_BFI_ACTIVITY, native: true, backend: "cpu", experts: paged };
    expect(post.mock.calls).toEqual([[serving], [{ type: HOST_BFI_ACTIVITY, native: true, backend: undefined }], [serving]]);
    expect(post.mock.calls[1]![0]).not.toHaveProperty("experts");
  });

  it("regression: the next model loaded without experts carries none", () => {
    const post = vi.fn();
    const { onLoaded, onServing } = createWorkerActivity(false, post);
    onLoaded({ ...loaded, experts: paged });
    onLoaded(loaded);
    onServing("cpu");
    expect(post.mock.calls[0]![0]).not.toHaveProperty("experts");
    expect(post.mock.calls[0]![0]).toMatchObject({ native: false, backend: "cpu" });
  });
});
