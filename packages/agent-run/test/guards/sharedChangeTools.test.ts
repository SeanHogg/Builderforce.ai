/**
 * The forced "change tools alone, call required" turn reads the run's `codeChangeTools`. Every surface now names the ONE set
 * (`CODE_CHANGE_TOOLS`, pipeline-bench D4), so that turn is the same on every surface — cloud, on-prem and workforce included
 * (each surface's own test pins that its policy names the set).
 */
import { describe, expect, it } from "vitest";
import type { ToolSchema } from "@builderforce/agent-tools";
import { CODE_CHANGE_TOOLS } from "../../src/policy/model/reask.js";
import { changeToolsOf, type TurnEnv } from "../../src/policy/guards/forced/turns.js";

const tool = (name: string): ToolSchema => ({ type: "function", function: { name, description: name, parameters: { type: "object", properties: {} } } }) as ToolSchema;
const SELECTED = ["read_file", "write_file", "edit_file", "run_command", "ask_user"].map(tool);

function envOf(codeChangeTools: readonly string[] | undefined): TurnEnv {
  return { ctx: { policy: { ...(codeChangeTools ? { codeChangeTools } : {}) } }, opts: { askTool: "ask_user" } } as unknown as TurnEnv;
}

describe("the forced change turn", () => {
  it("regression: the forced change turn offers the shared code-change tools on cloud, on-prem and workforce", () => {
    const names = changeToolsOf(envOf(CODE_CHANGE_TOOLS), SELECTED, true)?.map((t) => t.function.name);
    expect(names).toEqual(["write_file", "edit_file", "ask_user"]);
  });

  it("offers nothing to force for a run that names no change tools (before D4: every surface but the Brain)", () => {
    expect(changeToolsOf(envOf(undefined), SELECTED, true)).toBeNull();
  });
});
