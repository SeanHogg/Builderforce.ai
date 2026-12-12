import { beforeEach, describe, expect, it, vi } from "vitest";

const inspect = vi.hoisted(() => vi.fn());
const update = vi.hoisted(() => vi.fn(async () => undefined));

vi.mock("vscode", () => ({
  ConfigurationTarget: { Global: 1 },
  workspace: { getConfiguration: () => ({ inspect, update }) },
}));

import { AGENT_FLOW_SETTING, readAgentFlow, writeAgentFlow } from "./agentFlowSettings";

beforeEach(() => vi.clearAllMocks());

describe("agentFlowSettings", () => {
  it("names the contributed setting", () => {
    expect(AGENT_FLOW_SETTING).toBe("builderforce.agentFlow");
  });

  it("reads the default (Auto Flow) when nothing was saved", () => {
    inspect.mockReturnValue(undefined);
    expect(readAgentFlow()).toEqual({ mode: "auto", disabled: [] });
    expect(inspect).toHaveBeenCalledWith("agentFlow");
  });

  it("normalizes the saved user-scope value on read", () => {
    inspect.mockReturnValue({ globalValue: { mode: "manual", disabled: ["kimi", "kimi", 3], executor: "codex", reviewer: "codex" } });
    expect(readAgentFlow()).toEqual({ mode: "manual", disabled: ["kimi"], executor: "codex" });
  });

  it("regression: ignores a workspace value, which a cloned repository could ship", () => {
    inspect.mockReturnValue({ workspaceValue: { mode: "manual", executor: "codex" } });
    expect(readAgentFlow()).toEqual({ mode: "auto", disabled: [] });
  });

  it("falls back to the default for a garbage value", () => {
    inspect.mockReturnValue({ globalValue: "turbo" });
    expect(readAgentFlow()).toEqual({ mode: "auto", disabled: [] });
  });

  it("writes the normalized policy to the user settings", async () => {
    const saved = await writeAgentFlow({ mode: "manual", disabled: [" a "], executor: "claude-code", reviewer: "codex", junk: 1 });
    const expected = { mode: "manual", disabled: ["a"], executor: "claude-code", reviewer: "codex" };
    expect(update).toHaveBeenCalledWith("agentFlow", expected, 1);
    expect(saved).toEqual(expected);
  });

  it("never writes garbage a bad message carried", async () => {
    await writeAgentFlow({ mode: 5, disabled: "x" });
    expect(update).toHaveBeenCalledWith("agentFlow", { mode: "auto", disabled: [] }, 1);
  });
});
