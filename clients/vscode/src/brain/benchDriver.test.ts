import { beforeEach, describe, expect, it } from "vitest";
import { resetBrainRunStore } from "@seanhogg/builderforce-brain-embedded";
import { CONFORMANCE_ANSWER, CONFORMANCE_TOOL } from "@builderforce/agent-run";
import { scriptedBenchModel } from "@builderforce/pipeline-bench/scripted-model";
import { BENCH_READ_ONLY_PROMPT } from "@builderforce/pipeline-bench/driver-kit";
import type { ToolDef } from "../tools/fileTools";
import { vscodeBenchDriver, verifyOnlyTools } from "./benchDriver";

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
});

describe("verifyOnlyTools", () => {
  const ran: string[] = [];
  const shell: ToolDef = { name: "run_command", execute: async (args: Record<string, unknown>) => { ran.push(String(args.command)); return "ran"; } } as unknown as ToolDef;
  const other: ToolDef = { name: "list_files", execute: async () => "files" } as unknown as ToolDef;
  const workdir = { allows: (command: string) => command === "node verify.mjs" };

  beforeEach(() => { ran.length = 0; });

  it("regression: run_command runs only the prompt's verify command", async () => {
    const [run] = verifyOnlyTools([shell], workdir);
    expect(await run.execute({ command: "rm -rf ." }, "/w")).toContain("only the prompt's verify command");
    expect(await run.execute({ command: "node verify.mjs" }, "/w")).toBe("ran");
    expect(ran).toEqual(["node verify.mjs"]);
  });

  it("regression: the verify command is refused in the background", async () => {
    const [run] = verifyOnlyTools([shell], workdir);
    expect(await run.execute({ command: "node verify.mjs", background: true }, "/w")).toContain("only the prompt's verify command");
    expect(ran).toEqual([]);
  });

  it("leaves every other tool as it is", () => {
    expect(verifyOnlyTools([other], workdir)[0]).toBe(other);
  });
});
