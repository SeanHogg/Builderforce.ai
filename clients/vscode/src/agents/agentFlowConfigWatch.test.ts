import { beforeEach, describe, expect, it, vi } from "vitest";

type ConfigEvent = { affectsConfiguration: (s: string) => boolean };
const configListeners = vi.hoisted(() => [] as Array<(e: ConfigEvent) => void>);

vi.mock("vscode", () => ({
  workspace: {
    onDidChangeConfiguration: (listener: (e: ConfigEvent) => void) => {
      configListeners.push(listener);
      return { dispose() {} };
    },
  },
}));

import { watchAgentFlowSetting } from "./agentFlowConfigWatch";
import { AGENT_FLOW_SETTING } from "./agentFlowSettings";

const changed = (...keys: string[]): ConfigEvent => ({ affectsConfiguration: (s) => keys.includes(s) });

beforeEach(() => {
  configListeners.length = 0;
});

describe("watchAgentFlowSetting", () => {
  it("regression: a change to the agentFlow setting triggers the refresh", () => {
    const onChange = vi.fn();
    watchAgentFlowSetting(onChange);
    configListeners[0]!(changed(AGENT_FLOW_SETTING));
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it("regression: an unrelated setting does not trigger the refresh", () => {
    const onChange = vi.fn();
    watchAgentFlowSetting(onChange);
    configListeners[0]!(changed("builderforce.somethingElse"));
    expect(onChange).not.toHaveBeenCalled();
  });
});
