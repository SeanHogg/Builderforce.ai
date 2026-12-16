/** Test builders for bench runs: spans and runs in the shape drivers return. Test-only. */

import type { WorkflowMetric, WorkflowOperation, WorkflowStage } from "@builderforce/agent-run";
import type { BenchPrompt, BenchRun } from "./contract.js";

let sequence = 0;

/** One closed span: `[stage, operation?, durationMs]`, opened at `startedAt`. */
export function span(stage: WorkflowStage, operation: WorkflowOperation | undefined, durationMs: number, startedAt: number): WorkflowMetric {
  return {
    schemaVersion: 1, id: `${startedAt}:${++sequence}`, stage, entryPoint: "bench", step: 0, status: "completed",
    startedAt, endedAt: startedAt + durationMs, durationMs, ...(operation ? { operation } : {}),
  };
}

/** Spans laid end to end in the order given. */
export function spans(steps: readonly [WorkflowStage, WorkflowOperation | undefined, number][]): WorkflowMetric[] {
  let at = 1_000;
  return steps.map(([stage, operation, ms]) => { const m = span(stage, operation, ms, at); at += ms + 1; return m; });
}

export function benchRun(overrides: Partial<BenchRun> = {}): BenchRun {
  return {
    surface: "cloud", promptId: "read-only",
    workflow: spans([["start", undefined, 5], ["kernel", "model_request", 3], ["finish", "close_out", 2]]),
    toolCalls: [{ ordinal: 0, name: "list_files" }],
    modelTurns: { code: 2 },
    outcomeText: "Hello! Done.",
    usage: { inputTokens: 100, outputTokens: 10, cacheReadTokens: 50 },
    endToEndMs: 40,
    ...overrides,
  };
}

export function benchPrompt(overrides: Partial<BenchPrompt> = {}): BenchPrompt {
  return {
    id: "read-only", prompt: "List the files, then say hello.", fixture: "empty", surfaces: "all",
    accept: { tools: ["list_files"], finalIncludes: ["Hello"] }, expect: { answeredBy: "kernel", maxModelTurns: 2 },
    ...overrides,
  };
}
