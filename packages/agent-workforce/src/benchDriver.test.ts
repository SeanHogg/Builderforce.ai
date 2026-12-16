import { describe, expect, it } from "vitest";
import { CONFORMANCE_ANSWER, type ModelRequest, type ModelTransport } from "@builderforce/agent-run";
import { scriptedBenchModel } from "@builderforce/pipeline-bench/scripted-model";
import { BENCH_READ_ONLY_PROMPT } from "@builderforce/pipeline-bench/driver-kit";
import type { BenchModel, BenchPrompt } from "@builderforce/pipeline-bench/contract";
import { workforceBenchDriver } from "./benchDriver.js";

/** The read-only prompt as the workforce answers it: its own list tool (`env.fs.list`, advertised as `env_fs_list`), then prose. */
const listThenAnswer = () => scriptedBenchModel([
  { content: "", toolCalls: [{ id: "c1", name: "env_fs_list", arguments: "{}" }] },
  { content: CONFORMANCE_ANSWER },
]);

/** A bench model whose transport records every request it was asked. */
function recordingModel(inner: BenchModel, asked: ModelRequest[]): BenchModel {
  const transport: ModelTransport = { complete: (request, signal) => { asked.push(request); return inner.decorateTransport().complete(request, signal); } };
  return { ...inner, decorateTransport: () => transport };
}

describe("the workforce bench driver", () => {
  it("runs the read-only prompt through createEnvAgentHost and the real env port, and reads its spans, tool sequence and turns", async () => {
    const run = await workforceBenchDriver.start(BENCH_READ_ONLY_PROMPT, listThenAnswer(), new AbortController().signal);
    expect(run.surface).toBe("workforce");
    expect(run.error).toBeUndefined();
    // The host's setup is measured as the run's `surface` stage.
    expect(run.workflow.map((m) => m.stage)).toContain("surface");
    expect(run.toolCalls).toHaveLength(1);
    // The name the model is offered and calls (`toolName`: dots become underscores) — what surfaceProfile.json's `toolNames` maps.
    expect(run.toolCalls[0]!.name).toBe("env_fs_list");
    expect(run.toolCalls[0]!.blocked).toBeUndefined();
    expect(Object.values(run.modelTurns).reduce((a, b) => a + b, 0)).toBeGreaterThanOrEqual(2);
  });

  it("regression: the prompt's memory is seeded through the workforce's memory port and reaches the run's context pack", async () => {
    const asked: ModelRequest[] = [];
    const prompt: BenchPrompt = { ...BENCH_READ_ONLY_PROMPT, id: "memory-recall", prompt: "What did we decide about the release branch name?", memory: [{ key: "decision.release-branch-name", text: "The release branch is named release/next." }] };
    await workforceBenchDriver.start(prompt, recordingModel(scriptedBenchModel([{ content: "release/next" }]), asked), new AbortController().signal);
    expect(JSON.stringify(asked[0]?.messages)).toContain("release/next");
  });

  it("regression: env.run runs only the prompt's verify command in the fixture copy", async () => {
    const prompt: BenchPrompt = { ...BENCH_READ_ONLY_PROMPT, id: "single-edit", fixture: "edit", accept: { verify: "node verify.mjs" } };
    const asked: ModelRequest[] = [];
    const model = recordingModel(scriptedBenchModel([
      { content: "", toolCalls: [{ id: "c1", name: "env_run", arguments: JSON.stringify({ command: "node", args: ["greet.mjs"] }) }] },
      { content: "", toolCalls: [{ id: "c2", name: "env_run", arguments: JSON.stringify({ command: "node", args: ["verify.mjs"] }) }] },
      { content: "done" },
    ]), asked);
    const run = await workforceBenchDriver.start(prompt, model, new AbortController().signal);
    // Each request carries the whole conversation so far, so the tool rows are read from the last one: both calls' results, in order.
    const last = asked[asked.length - 1];
    const toolRows = (last?.messages ?? []).filter((message) => message.role === "tool").map((message) => message.content);
    expect(toolRows).toHaveLength(2);
    expect(toolRows[0]).toContain("126");
    expect(toolRows[1]).not.toContain("may not run here");
    expect(typeof run.verified).toBe("boolean");
  });
});
