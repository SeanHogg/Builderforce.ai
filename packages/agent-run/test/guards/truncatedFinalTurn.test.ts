/**
 * A3's final (tool-less) turn cut off by the output limit (VS Code chat #177161): the cut-off report is NOT the run's answer. The kernel
 * continues it with another FINAL turn - the guards' finish stays due, so no tool is handed back - bounded by the shared
 * `MAX_INTERRUPTED_RETRIES` budget, and only when the loop has a step left to run it in.
 */
import { describe, expect, it } from "vitest";
import type { Capability } from "@builderforce/agent-tools";
import {
  continuesTruncated,
  MAX_FINAL_CONTINUATIONS,
  MAX_INTERRUPTED_RETRIES,
  nextRetry,
  runAgent,
  type RetryFacts,
  TRUNCATED_CONTINUE_DIRECTIVE,
  TRUNCATED_FINAL_CONTINUE_DIRECTIVE,
  type ModelCompletion,
  type ModelRequest,
  type PlatformTools,
  type RunEvent,
  type RunPorts,
  type RunPolicy,
} from "../../src/index.js";
import { TEST_POLICY, TEST_TASK, schemas } from "../support/policyContext.js";
import { freshState } from "../../src/runState.js";

const cut = (content: string): ModelCompletion => ({ content, model: "m1", interrupted: "truncated", finishReason: "length" });
const done = (content: string): ModelCompletion => ({ content, model: "m1", finishReason: "stop" });

/** A run that resumes with A3's finish already due: its very next turn is the final report. */
async function runFinalTurn(
  script: ModelCompletion[],
  policy: RunPolicy = { ...TEST_POLICY, levers: ["a3_progress_detector"] },
  /** A SURFACE-final first turn (`TurnMenu.final`) instead of A3's finish: only the first step's menu is final. */
  surfaceFinalFirstStep = false,
) {
  const requests: ModelRequest[] = [];
  const events: RunEvent[] = [];
  const accepted: Array<{ step: number; content: string }> = [];
  let n = 0;
  const platform: PlatformTools = {
    closed: true,
    verbatimText: true,
    schemas: () => schemas(["edit_file", "git_status"]),
    selection: { query: "", limit: 50, required: new Set<string>() },
    execute: async () => ({ data: { ok: true } }),
    ...(surfaceFinalFirstStep ? { turn: (env: { step: number }) => (env.step === 0 ? { final: true as const } : undefined) } : {}),
  };
  const state = freshState(policy);
  if (!surfaceFinalFirstStep) state.guards = { finishDue: true };
  const ports: RunPorts = {
    model: {
      complete: async (request) => {
        requests.push(JSON.parse(JSON.stringify(request)) as ModelRequest);
        const turn = script[n++];
        if (!turn) throw new Error(`script exhausted after ${n - 1} call(s)`);
        return turn;
      },
    },
    capabilities: { capabilities: new Set<Capability>() },
    store: { load: () => undefined, save: () => undefined },
    events: { emit: (event) => { events.push(event); } },
    human: { ask: async () => ({ kind: "paused" }) },
    context: { pack: () => ({ focus: [], facts: [], recall: [] }) },
    platform,
    delivery: { rungs: () => [], finalAccepted: (turn) => { accepted.push(turn); } },
  };
  const outcome = await runAgent({ task: TEST_TASK, policy, ports, resume: state });
  return { outcome, requests, events, accepted };
}

const retries = (events: RunEvent[]) => events.filter((event) => event.kind === "run.retry");

describe("a final turn cut off by the output limit", () => {
  it("regression: a final turn cut off by the output limit is continued with a tool-less turn and the answer is completed", async () => {
    const { outcome, requests, events, accepted } = await runFinalTurn([cut("The plan assigns execution and independent review to the best"), done(" model available.")]);

    expect(requests).toHaveLength(2);
    // Neither turn advertises a tool: the continuation of a forced closing turn never hands them back.
    expect(requests[0]!.tools ?? []).toEqual([]);
    expect(requests[1]!.tools ?? []).toEqual([]);
    expect(requests[1]!.toolChoice).toBeUndefined();
    // The partial reply stays in the transcript as the assistant's row, followed by the final-turn directive.
    const rows = requests[1]!.messages;
    expect(rows.at(-2)).toMatchObject({ role: "assistant", content: "The plan assigns execution and independent review to the best" });
    expect(rows.at(-1)).toMatchObject({ role: "user", content: TRUNCATED_FINAL_CONTINUE_DIRECTIVE });
    expect(outcome).toMatchObject({ kind: "finished", output: "model available." });
    expect(retries(events)).toEqual([
      { kind: "run.retry", step: 0, reason: "truncated", attempt: 1, max: MAX_INTERRUPTED_RETRIES, finishReason: "length", model: "m1" },
    ]);
    // The cut-off report was never accepted as the answer; the completed one was.
    expect(accepted).toEqual([{ step: expect.any(Number), content: " model available." }]);
    // The finish is spent once the closing turn was finally answered.
    expect(outcome.state.guards.finishDue).toBeUndefined();
  });

  it("regression: the final-turn directive is its own text, and the ordinary directive is unchanged", () => {
    expect(TRUNCATED_FINAL_CONTINUE_DIRECTIVE).not.toBe(TRUNCATED_CONTINUE_DIRECTIVE);
    expect(TRUNCATED_FINAL_CONTINUE_DIRECTIVE).toMatch(/without repeating/);
    expect(TRUNCATED_FINAL_CONTINUE_DIRECTIVE).toMatch(/without reasoning at length/);
    expect(TRUNCATED_CONTINUE_DIRECTIVE).toMatch(/^Your last reply was cut off by the output limit\./);
  });

  it("regression: a truncated final turn gets exactly ONE continuation (its own budget); a second cut-off settles on what was written", async () => {
    const script = [cut("a"), cut("b"), cut("c")];

    const { outcome, requests, accepted } = await runFinalTurn(script);

    expect(requests).toHaveLength(MAX_FINAL_CONTINUATIONS + 1);
    expect(requests.every((request) => (request.tools ?? []).length === 0)).toBe(true);
    const directives = (requests.at(-1)?.messages ?? []).filter((m) => m.content === TRUNCATED_FINAL_CONTINUE_DIRECTIVE);
    expect(directives).toHaveLength(MAX_FINAL_CONTINUATIONS);
    expect(outcome).toMatchObject({ kind: "finished", output: "b" });
    expect(accepted).toEqual([{ step: expect.any(Number), content: "b" }]);
  });

  it("regression: the continuation of a SURFACE-final turn stays tool-less though the surface's next menu is not final", async () => {
    const { outcome, requests } = await runFinalTurn([cut("partial"), done(" rest")], { ...TEST_POLICY }, true);
    expect(requests).toHaveLength(2);
    expect(requests[1]!.tools ?? []).toEqual([]);
    expect(outcome).toMatchObject({ kind: "finished", output: "rest" });
  });

  it("regression: the final-turn budget does not borrow from retries an earlier interrupted turn already spent", () => {
    const facts: RetryFacts = { retries: MAX_INTERRUPTED_RETRIES };
    nextRetry(facts, "truncated", true);
    expect(continuesTruncated(facts, "truncated", true)).toBe(true);
    nextRetry(facts, "truncated", true);
    expect(continuesTruncated(facts, "truncated", true)).toBe(false);
  });

  it("regression: a truncated final turn with no step left settles as before", async () => {
    const { outcome, requests, events, accepted } = await runFinalTurn(
      [cut("partial report"), done("never asked")],
      { ...TEST_POLICY, levers: ["a3_progress_detector"], budgets: { steps: 1 } },
    );

    expect(requests).toHaveLength(1);
    expect(outcome).toMatchObject({ output: "partial report" });
    expect(retries(events)).toHaveLength(1);
    expect(accepted).toEqual([{ step: expect.any(Number), content: "partial report" }]);
    expect(outcome.state.guards.finishDue).toBeUndefined();
  });
});
