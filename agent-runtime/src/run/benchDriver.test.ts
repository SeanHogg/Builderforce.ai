import { describe, expect, it, vi } from "vitest";
import { CONFORMANCE_ANSWER, CONFORMANCE_TOOL, type ModelCompletion } from "@builderforce/agent-run";
import { BENCH_LANES, type BenchModel } from "@builderforce/pipeline-bench/contract";
import type { ShellCapability } from "@builderforce/agent-tools";
import { scriptedBenchModel } from "@builderforce/pipeline-bench/scripted-model";
import { BENCH_READ_ONLY_PROMPT, benchRefusal, isBlockedResult } from "@builderforce/pipeline-bench/driver-kit";
import { onPremBench, verifyOnlyShell } from "./benchDriver.js";

describe("the on-prem bench driver", () => {
  it("runs the read-only prompt through runOnPremAgent on the relay's real provider over the fixture copy, and reads its spans back from the relay's audit rows", async () => {
    const run = await onPremBench.start(BENCH_READ_ONLY_PROMPT, scriptedBenchModel(), new AbortController().signal);
    expect(run.error).toBeUndefined();
    expect(run.outcomeText).toBe(CONFORMANCE_ANSWER);
    expect(run.workflow.length).toBeGreaterThan(0);
    expect(run.workflow.every((m) => m.status !== "running")).toBe(true);
    expect(run.toolCalls.map((c) => c.name)).toEqual([CONFORMANCE_TOOL]);
    expect(Object.values(run.modelTurns).reduce((a, b) => a + b, 0)).toBe(2);
  });
});

describe("the on-prem bench driver — child lanes", () => {
  /** A bench model whose lanes are told apart: the main lane spawns two sub-agents then answers; each child lane answers with its name. */
  function lanedModel(asked: string[]): BenchModel {
    const turns = new Map<string, number>();
    const main: ModelCompletion[] = [
      { content: "", toolCalls: [{ id: "s1", name: "spawn_agent", arguments: JSON.stringify({ label: "a", task: "Summarize a.md", role: "explore" }) }] },
      { content: "", toolCalls: [{ id: "s2", name: "spawn_agent", arguments: JSON.stringify({ label: "b", task: "Summarize b.md", role: "explore" }) }] },
      { content: "Both summarized." },
    ];
    const laned = (lane: string): BenchModel => ({
      mode: "replay",
      lane,
      forLane: (other) => laned(other),
      decorateStream: () => { throw new Error("the on-prem path asks a transport"); },
      decorateTransport: () => ({
        complete: async () => {
          const turn = turns.get(lane) ?? 0;
          turns.set(lane, turn + 1);
          asked.push(lane);
          return lane === BENCH_LANES.main ? main[Math.min(turn, main.length - 1)]! : { content: `${lane} done` };
        },
      }),
      requests: () => [],
    });
    return laned(BENCH_LANES.main);
  }

  it("regression: each spawned sub-agent answers on its own lane, in spawn order, never on the owner's", async () => {
    const asked: string[] = [];
    const run = await onPremBench.start(BENCH_READ_ONLY_PROMPT, lanedModel(asked), new AbortController().signal);
    expect(run.error).toBeUndefined();
    expect(run.outcomeText).toBe("Both summarized.");
    expect(asked.filter((lane) => lane !== BENCH_LANES.main)).toEqual([BENCH_LANES.child(0), BENCH_LANES.child(1)]);
    expect(asked.filter((lane) => lane === BENCH_LANES.main)).toHaveLength(3);
  });
});

describe("verifyOnlyShell", () => {
  const shell = (): ShellCapability => ({
    run: vi.fn(async () => ({ ok: true, stdout: "ran", exitCode: 0 })),
    authorize: vi.fn(async () => ({ allowed: true })),
    start: vi.fn(),
    poll: vi.fn(),
    kill: vi.fn(),
  }) as unknown as ShellCapability;
  const workdir = { allows: (command: string) => command === "node verify.mjs" };

  it("regression: refuses every command but the prompt's verify, through the shell's own authorize step, and never runs it", async () => {
    const real = shell();
    const narrowed = verifyOnlyShell(real, workdir);
    expect(await narrowed.authorize!("rm -rf .", {})).toMatchObject({ allowed: false });
    expect(await narrowed.run("rm -rf .")).toMatchObject({ ok: false });
    expect(real.run).not.toHaveBeenCalled();
  });

  it("regression: a refused command answers with the kit's ONE refusal, at authorize and at run, so the call's own result marks it", async () => {
    const narrowed = verifyOnlyShell(shell(), workdir);
    const authorized = await narrowed.authorize!("rm -rf .", {});
    expect(authorized.reason).toBe(benchRefusal("rm -rf ."));
    const ran = await narrowed.run("git push");
    expect(isBlockedResult({ ok: false, code: "refused", error: authorized.reason })).toBe(true);
    expect(isBlockedResult({ ok: false, action: "push", error: (ran as { error?: string }).error })).toBe(true);
  });

  it("runs the verify command on the real shell, and turns background jobs off", async () => {
    const real = shell();
    const narrowed = verifyOnlyShell(real, workdir);
    expect(await narrowed.authorize!("node verify.mjs", {})).toEqual({ allowed: true });
    expect(await narrowed.run("node verify.mjs")).toMatchObject({ ok: true, stdout: "ran" });
    expect(narrowed.start).toBeUndefined();
    expect(narrowed.poll).toBeUndefined();
    expect(narrowed.kill).toBeUndefined();
  });
});
