import { describe, expect, it, vi } from "vitest";
import { openRun, type RunPorts } from "../../src/index.js";
import { openingAnswer } from "../../src/policy/context/openingAnswer.js";
import { TEST_POLICY, TEST_TASK } from "../support/policyContext.js";

const prompt = "What did we decide about the staging cluster name?";
const task = { ...TEST_TASK, prompt };
const record = "Decision on record: the staging cluster is named east.";
const pack = { focus: [], facts: [], recall: [record] };

describe("opening answers", () => {
  it.each(["Hi!", "Hola!", "Bonjour!", "Hallo!", "Olá!"])("returns a standalone greeting in kind (%s)", prompt => {
    expect(openingAnswer({ ...task, prompt }, pack)).toEqual({ source: "prefetch", text: prompt });
  });
  it("regression: a greeting cannot drop work, an attachment or a follow-up", () => {
    expect(openingAnswer({ ...task, prompt: "hi, fix this" }, pack)).toBeUndefined();
    expect(openingAnswer({ ...task, prompt: "hi", attachments: [{ name: 'issue.txt' }] }, pack)).toBeUndefined();
    expect(openingAnswer({ ...task, prompt: "hi", transcript: [{ role: "assistant", content: "go on" }] }, pack)).toBeUndefined();
  });
  it("leaves ordinary notes, ambiguous decisions and unrelated subjects to the model", () => {
    for (const recall of [[record.slice(20)], [record, record.replace("east", "west")], [record.replace("staging", "test")]]) {
      expect(openingAnswer(task, { ...pack, recall })).toBeUndefined();
    }
  });
  it.each([["hi", "prefetch", "Hi!"], [prompt, "memory", "the staging cluster is named east."]])(
    "regression: %s settles once without a model call", async (prompt, source, output) => {
      const complete = vi.fn(async () => ({ content: "fallback" }));
      const operations: (string | undefined)[] = [];
      const ports: RunPorts = {
        model: { complete }, store: { load: () => undefined, save: () => undefined },
        capabilities: { capabilities: new Set() },
        human: { ask: async () => ({ kind: "paused" }) },
        events: { emit() {}, workflow(metric) { if (metric.status === 'completed') operations.push(metric.operation); } },
        context: { pack: () => pack },
      };
      expect(await openRun({ task: { ...task, prompt }, policy: TEST_POLICY, ports })).toMatchObject({ kind: "finished", output });
      expect(complete).not.toHaveBeenCalled();
      expect(operations.filter(op => op?.startsWith("answered_"))).toEqual(["answered_" + source]);
    });
});
