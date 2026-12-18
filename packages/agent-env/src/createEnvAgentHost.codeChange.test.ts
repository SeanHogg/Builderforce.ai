/** A workforce agent's policy names the ONE code-change set (pipeline-bench D4), so its planning run moves to code on its first edit. */
import { describe, expect, it } from "vitest";
import { CODE_CHANGE_TOOLS } from "@builderforce/agent-run";
import { agentPolicy } from "./createEnvAgentHost.js";

describe("agentPolicy (workforce)", () => {
  it("regression: a workforce run names the shared code-change tools, so the forced change turn and the coder re-ask apply", () => {
    expect(agentPolicy({ id: "a1", role: "code", tools: ["env_fs_write"] }, []).codeChangeTools).toBe(CODE_CHANGE_TOOLS);
  });
});
