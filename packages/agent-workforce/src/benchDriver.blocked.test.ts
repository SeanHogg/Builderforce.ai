/** The workforce driver marks a call blocked from its own result only: a Shield report names a tool, never a call (pipeline-bench §4). */
import { describe, expect, it } from "vitest";
import { scriptedBenchModel } from "@builderforce/pipeline-bench/scripted-model";
import { BENCH_READ_ONLY_PROMPT } from "@builderforce/pipeline-bench/driver-kit";
import { workforceBenchDriver } from "./benchDriver.js";

const read = (id: string, path: string) => ({ id, name: "read_file", arguments: JSON.stringify({ path }) });

describe("the workforce bench driver — Shield refusals", () => {
  it("regression: a Shield report marks only the call the port refused, never a same-name sibling dispatched beside it", async () => {
    const run = await workforceBenchDriver.start({ ...BENCH_READ_ONLY_PROMPT, id: "single-edit", fixture: "edit" }, scriptedBenchModel([
      // One turn, two reads: the first is allowed, the second (a `..` path) is refused by the port's Shield.
      { content: "", toolCalls: [read("r1", "greet.mjs"), read("r2", "../outside.txt")] },
      { content: "done" },
    ]), new AbortController().signal);
    expect(run.error).toBeUndefined();
    expect(run.toolCalls.map((call) => [call.name, call.blocked === true])).toEqual([
      ["read_file", false],
      ["read_file", true],
    ]);
  });
});
