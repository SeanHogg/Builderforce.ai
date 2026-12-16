/** The on-prem driver records every call from its own result, owner and sub-agents alike, each on its run's lane (pipeline-bench §4). */
import { describe, expect, it } from "vitest";
import type { ModelCompletion } from "@builderforce/agent-run";
import { BENCH_LANES, type BenchModel, type BenchPrompt } from "@builderforce/pipeline-bench/contract";
import { BENCH_READ_ONLY_PROMPT } from "@builderforce/pipeline-bench/driver-kit";
import { onPremBench } from "./benchDriver.js";

/** The `edit` fixture, whose only command the bench runs is its verify. */
const VERIFY_PROMPT: BenchPrompt = { ...BENCH_READ_ONLY_PROMPT, id: "single-edit", fixture: "edit", accept: { verify: "node verify.mjs" } };

const runCommand = (id: string, command: string): ModelCompletion => ({ content: "", toolCalls: [{ id, name: "run_command", arguments: JSON.stringify({ command }) }] });

/** A bench model whose lanes answer from their own scripts, in turn order; a lane past its script repeats its last answer. */
function scriptedLanes(scripts: Record<string, ModelCompletion[]>): BenchModel {
  const turns = new Map<string, number>();
  const laned = (lane: string): BenchModel => ({
    mode: "replay",
    lane,
    forLane: (other) => laned(other),
    decorateStream: () => { throw new Error("the on-prem path asks a transport"); },
    decorateTransport: () => ({
      complete: async () => {
        const script = scripts[lane] ?? [{ content: `${lane} done` }];
        const turn = turns.get(lane) ?? 0;
        turns.set(lane, turn + 1);
        return script[Math.min(turn, script.length - 1)]!;
      },
    }),
    requests: () => [],
  });
  return laned(BENCH_LANES.main);
}

describe("the on-prem bench driver — blocked calls and child lanes", () => {
  it("regression: a sub-agent's refused run_command does not mark the owner's next, allowed run_command; the child's call is recorded on its lane", async () => {
    const run = await onPremBench.start(VERIFY_PROMPT, scriptedLanes({
      [BENCH_LANES.main]: [
        { content: "", toolCalls: [{ id: "s1", name: "spawn_agent", arguments: JSON.stringify({ label: "a", task: "Run greet.mjs.", role: "code" }) }] },
        runCommand("m1", "node verify.mjs"),
        { content: "Checked." },
      ],
      [BENCH_LANES.child(0)]: [runCommand("c1", "node greet.mjs"), { content: "Refused." }],
    }), new AbortController().signal);
    expect(run.error).toBeUndefined();
    const calls = run.toolCalls.map(({ name, blocked, ...rest }) => ({ name, lane: (rest as { lane?: string }).lane ?? BENCH_LANES.main, blocked: blocked === true }));
    expect(calls).toEqual([
      { name: "run_command", lane: BENCH_LANES.child(0), blocked: true },
      { name: "spawn_agent", lane: BENCH_LANES.main, blocked: false },
      { name: "run_command", lane: BENCH_LANES.main, blocked: false },
    ]);
  });
});
