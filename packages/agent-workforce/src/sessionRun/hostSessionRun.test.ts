/** How a host stores what a run ended with, by the real kernel, against an API that answers from memory. */
import { describe, expect, it, vi } from "vitest";
import { PlatformCallError } from "../fetchJson.js";
import type { SessionRunBrief } from "./contract.js";
import { hostSessionRun, type SessionRunHostDeps } from "./hostSessionRun.js";

const brief: SessionRunBrief = {
  runId: 7, sessionId: "s1", projectId: 3, agent: { name: "Content" }, model: null, tools: [],
  canvasTool: { path: "/canvas", agent: { id: "manifest:content", name: "Content", runId: 7 } }, prompt: "Write the plan.",
};
const refusal = (status: number) => new PlatformCallError(`failed (${status}).`, status, { error: "no" });

function hosted(api: Partial<SessionRunHostDeps["api"]>) {
  const onUnsaved = vi.fn<(save: () => Promise<boolean>) => void>();
  const onDiscarded = vi.fn();
  const report = vi.fn<SessionRunHostDeps["api"]["report"]>(async () => ({ status: "running", accepted: true, controls: [] }));
  const review = vi.fn<SessionRunHostDeps["api"]["review"]>(async () => undefined);
  const { over } = hostSessionRun({
    brief,
    runtime: { id: "tab", session: { services: () => [], onState: () => () => undefined } },
    api: { report, finish: async () => undefined, review, ...api },
    complete: async () => ({ model: "served-1", choices: [{ message: { role: "assistant", content: "Done." }, finish_reason: "stop" }] }),
    canvas: { call: async () => ({}) } as unknown as SessionRunHostDeps["canvas"],
    onStored: () => undefined, onFault: () => undefined, onUnsaved, onDiscarded, saveWithinMs: 0,
  });
  return { over, onUnsaved, onDiscarded, report, review };
}

describe("storing how a run ended", () => {
  it.each([403, 404])("regression: a result answered with %i is discarded with the reason, and is not offered again", async (status) => {
    const finish = vi.fn(async () => { throw refusal(status); });
    const { over, onUnsaved, onDiscarded, review } = hosted({ finish });
    await over;
    expect(finish).toHaveBeenCalledTimes(1);
    expect(onDiscarded).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ status }));
    expect(onUnsaved).not.toHaveBeenCalled();
    expect(review).not.toHaveBeenCalled();
  });

  it.each([401, 500])("offers a result answered with %i again: it may still be stored", async (status) => {
    const finish = vi.fn().mockRejectedValueOnce(refusal(status)).mockResolvedValue(undefined);
    const { over, onUnsaved, onDiscarded, review } = hosted({ finish });
    await over;
    expect(onDiscarded).not.toHaveBeenCalled();
    expect(await onUnsaved.mock.calls[0]![0]()).toBe(true);
    expect(review).toHaveBeenCalledTimes(1);
  });

  it("regression: a later try that finds the run gone leaves nothing to save, and says why", async () => {
    const finish = vi.fn().mockRejectedValueOnce(refusal(500)).mockRejectedValue(refusal(404));
    const { over, onUnsaved, onDiscarded } = hosted({ finish });
    await over;
    expect(await onUnsaved.mock.calls[0]![0]()).toBe(true);
    expect(onDiscarded).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ status: 404 }));
  });

  it("regression: a report, a finish and a check each get the signal that gives them up", async () => {
    const finish = vi.fn<SessionRunHostDeps["api"]["finish"]>(async () => undefined);
    const { over, report, review } = hosted({ finish });
    await over;
    expect(report.mock.calls[0]![4]).toBeInstanceOf(AbortSignal);
    expect(finish.mock.calls[0]![3]).toBeInstanceOf(AbortSignal);
    expect(review.mock.calls[0]![2]).toBeInstanceOf(AbortSignal);
  });
});
