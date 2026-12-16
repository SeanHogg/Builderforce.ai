import { beforeEach, describe, expect, it } from "vitest";
import { resetBrainRunStore } from "@seanhogg/builderforce-brain-embedded";
import { CONFORMANCE_ANSWER, CONFORMANCE_TOOL } from "@builderforce/agent-run";
import { recordingStreamModel, scriptedBenchModel } from "@builderforce/pipeline-bench/scripted-model";
import { BENCH_LANES, type BenchModel } from "@builderforce/pipeline-bench/contract";
import { BENCH_MEMORY_PROMPT, BENCH_READ_ONLY_PROMPT, benchRecorder, isBlockedResult } from "@builderforce/pipeline-bench/driver-kit";
import type { ToolDef } from "../tools/fileTools";
import { benchStreamPort, vscodeBenchDriver, verifyOnlyTools } from "./benchDriver";

beforeEach(() => resetBrainRunStore());

describe("the VSIX bench driver", () => {
  it("runs the read-only prompt through createBrainRunHost and reads the host setup and run spans from the run cell", async () => {
    const run = await vscodeBenchDriver.start(BENCH_READ_ONLY_PROMPT, scriptedBenchModel(), new AbortController().signal);
    expect(run.error).toBeUndefined();
    expect(run.workflow.length).toBeGreaterThan(0);
    // The host's own setup steps are measured as `surface` operations before the run opens.
    expect(run.workflow.map((m) => m.operation)).toEqual(expect.arrayContaining(["host_policy_gates", "host_tool_catalog", "host_model_setup"]));
    expect(run.toolCalls.map((c) => c.name)).toEqual([CONFORMANCE_TOOL]);
    expect(run.outcomeText).toContain(CONFORMANCE_ANSWER);
  });

  it("regression: the prompt's memory reaches the run through the host's project memory port", async () => {
    const asked: string[] = [];
    const model = recordingStreamModel(scriptedBenchModel([{ content: "release/next" }]), asked);
    const run = await vscodeBenchDriver.start(BENCH_MEMORY_PROMPT, model, new AbortController().signal);
    expect(run.error).toBeUndefined();
    expect(asked[0]).toContain(BENCH_MEMORY_PROMPT.memory![0]!.text);
  });
});

describe("benchStreamPort", () => {
  /** A bench model that names the lane each stream it hands out answers on. */
  function lanes(handed: string[]): BenchModel {
    const laned = (lane: string): BenchModel => ({
      ...scriptedBenchModel(),
      lane,
      forLane: (other) => laned(other),
      decorateStream: () => { handed.push(lane); return scriptedBenchModel().decorateStream(); },
    });
    return laned(BENCH_LANES.main);
  }
  const owner = () => undefined;

  it("regression: an owner turn after a child's report answers on main, and each child on the lane of the spawn index the host hands it", async () => {
    const handed: string[] = [];
    const port = benchStreamPort(lanes(handed), benchRecorder("vscode", BENCH_READ_ONLY_PROMPT));
    await port(owner);
    await port(undefined, undefined, undefined, { child: 0 });
    // The idle owner, woken by the child's report, sets up a new run of its own.
    await port(owner);
    await port(undefined, undefined, undefined, { child: 1 });
    expect(handed).toEqual([BENCH_LANES.main, BENCH_LANES.child(0), BENCH_LANES.main, BENCH_LANES.child(1)]);
  });
});

describe("verifyOnlyTools", () => {
  const ran: string[] = [];
  const shell: ToolDef = { name: "run_command", execute: async (args: Record<string, unknown>) => { ran.push(String(args.command)); return "ran"; } } as unknown as ToolDef;
  const other: ToolDef = { name: "list_files", execute: async () => "files" } as unknown as ToolDef;
  const workdir = { allows: (command: string) => command === "node verify.mjs" };

  beforeEach(() => { ran.length = 0; });

  it("regression: run_command runs only the prompt's verify command; a refused call answers with the kit's refusal, which marks it blocked", async () => {
    const [run] = verifyOnlyTools([shell], workdir);
    const refused = await run!.execute({ command: "rm -rf ." }, "/w");
    expect(isBlockedResult(refused)).toBe(true);
    expect(await run!.execute({ command: "node verify.mjs" }, "/w")).toBe("ran");
    expect(ran).toEqual(["node verify.mjs"]);
  });

  it("regression: the verify command is refused in the background", async () => {
    const [run] = verifyOnlyTools([shell], workdir);
    expect(await run!.execute({ command: "node verify.mjs", background: true }, "/w")).toContain("only the prompt's verify command");
    expect(ran).toEqual([]);
  });

  it("hands every other tool through as it is", async () => {
    expect(verifyOnlyTools([other], workdir)[0]).toBe(other);
  });
});
