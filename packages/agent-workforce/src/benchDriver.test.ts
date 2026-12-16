import { describe, expect, it } from "vitest";
import { CONFORMANCE_ANSWER, type ModelRequest, type ModelTransport } from "@builderforce/agent-run";
import { scriptedBenchModel } from "@builderforce/pipeline-bench/scripted-model";
import { BENCH_MEMORY_PROMPT, BENCH_READ_ONLY_PROMPT, benchRefusal } from "@builderforce/pipeline-bench/driver-kit";
import type { BenchModel, BenchPrompt } from "@builderforce/pipeline-bench/contract";
import { reportCancel, workforceBenchDriver } from "./benchDriver.js";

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
    const run = await workforceBenchDriver.start(BENCH_MEMORY_PROMPT, recordingModel(scriptedBenchModel([{ content: "release/next" }]), asked), new AbortController().signal);
    expect(run.error).toBeUndefined();
    expect(JSON.stringify(asked[0]?.messages)).toContain(BENCH_MEMORY_PROMPT.memory![0]!.text);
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
    // The last request carries both calls' results, in order.
    const toolRows = (asked.at(-1)?.messages ?? []).filter((message) => message.role === "tool").map((message) => message.content);
    expect(toolRows).toHaveLength(2);
    // An env.run row is the port's JSON result (`{ exitCode, output, truncated }`): the refusal is its `output`, unescaped.
    const refused = JSON.parse(toolRows[0] ?? "") as { exitCode: number; output: string };
    expect(refused.exitCode).toBe(126);
    expect(refused.output).toContain(benchRefusal("node greet.mjs"));
    expect(toolRows[1]).not.toContain("only the prompt's verify command");
    // greet.mjs was never edited, so the prompt's verify fails.
    expect(run.verified).toBe(false);
  });

  it("regression: the refused env.run is recorded blocked, after its gating; the verify run is not", async () => {
    const prompt: BenchPrompt = { ...BENCH_READ_ONLY_PROMPT, id: "single-edit", fixture: "edit", accept: { verify: "node verify.mjs" } };
    const run = await workforceBenchDriver.start(prompt, scriptedBenchModel([
      { content: "", toolCalls: [{ id: "c1", name: "env_run", arguments: JSON.stringify({ command: "node", args: ["greet.mjs"] }) }] },
      { content: "", toolCalls: [{ id: "c2", name: "env_run", arguments: JSON.stringify({ command: "node", args: ["verify.mjs"] }) }] },
      { content: "done" },
    ]), new AbortController().signal);
    expect(run.toolCalls).toEqual([
      { ordinal: 0, name: "env_run", blocked: true },
      { ordinal: 1, name: "env_run" },
    ]);
  });
});

describe("reportCancel", () => {
  it("regression: a Stop's cancel that fails is reported as the run's error, never dropped", async () => {
    const reported: string[] = [];
    reportCancel(Promise.reject(new Error("no such run")), (error) => reported.push(error));
    reportCancel(Promise.resolve(), (error) => reported.push(error));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(reported).toEqual(["cancel: no such run"]);
  });
});
