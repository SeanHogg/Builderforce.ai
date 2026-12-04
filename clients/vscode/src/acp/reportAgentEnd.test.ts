import { beforeEach, describe, expect, it, vi } from "vitest";

const showError = vi.hoisted(() => vi.fn(async (..._args: unknown[]): Promise<string | undefined> => undefined));
const update = vi.hoisted(() => vi.fn());
const openSettings = vi.hoisted(() => vi.fn(async () => undefined));

vi.mock("vscode", () => ({
  l10n: { t: (message: string, ...args: unknown[]) => message.replace(/\{(\d+)\}/g, (_m, i: string) => String(args[Number(i)])) },
  window: { showErrorMessage: showError },
  workspace: { getConfiguration: () => ({ update }) },
  ConfigurationTarget: { Global: 1 },
}));
vi.mock("../agents/openAgentSettings", () => ({ openAgentSettings: openSettings }));

import { reportAgentEnd } from "./reportAgentEnd";

beforeEach(() => {
  showError.mockReset().mockResolvedValue(undefined);
  update.mockReset();
  openSettings.mockClear();
});

describe("reportAgentEnd", () => {
  it("shows the plain reason when no command was missing", async () => {
    await reportAgentEnd("agent exited", undefined);
    expect(showError).toHaveBeenCalledOnce();
    expect(showError).toHaveBeenCalledWith("agent exited");
  });

  it("a missing third-party agent offers only 'Open agent settings', and opens them when picked", async () => {
    showError.mockResolvedValue("Open agent settings");
    await reportAgentEnd("x", { agentId: "claude-code", label: "Claude Code", command: "claude" });
    const args = showError.mock.calls[0] as string[];
    expect(args[0]).toContain("Claude Code");
    expect(args[0]).toContain('"claude"');
    expect(args.slice(1)).toEqual(["Open agent settings"]);
    expect(openSettings).toHaveBeenCalledOnce();
    expect(update).not.toHaveBeenCalled();
  });

  it("a missing BuilderForce runtime also offers the in-process switch, and applies it when picked", async () => {
    showError.mockResolvedValue("Use the in-process runtime");
    await reportAgentEnd("x", { agentId: "builderforce", label: "BuilderForce runtime", command: "builderforce" });
    const args = showError.mock.calls[0] as string[];
    expect(args.slice(1)).toEqual(["Open agent settings", "Use the in-process runtime"]);
    expect(update).toHaveBeenCalledWith("agentRuntime.transport", "inProcess", 1);
    expect(openSettings).not.toHaveBeenCalled();
  });

  it("dismissing the toast does nothing further", async () => {
    await reportAgentEnd("x", { agentId: "builderforce", label: "BuilderForce runtime", command: "builderforce" });
    expect(openSettings).not.toHaveBeenCalled();
    expect(update).not.toHaveBeenCalled();
  });
});
