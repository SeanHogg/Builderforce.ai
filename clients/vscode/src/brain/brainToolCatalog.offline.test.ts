import { afterEach, describe, expect, it, vi } from "vitest";

/**
 * Offline, the run's catalog is its LOCAL tools: the platform catalog (a network read) is left out when
 * it fails or hangs, the reason is logged, and the turn is never held past the budget.
 */

const mocks = vi.hoisted(() => ({ listPlatformTools: vi.fn(), log: vi.fn() }));

vi.mock("@seanhogg/builderforce-brain-embedded", () => ({
  codeChangesOf: () => [],
  getRunSnapshot: () => ({ appended: [], error: "" }),
  getRunTrace: () => [],
  isModelReply: () => false,
  queueRunSteering: vi.fn(),
}));
vi.mock("../tools/fileTools", () => ({
  TOOL_DEFS: [
    { name: "read_file", description: "", parameters: {}, mutating: false, execute: async () => "" },
    { name: "write_file", description: "", parameters: {}, mutating: true, execute: async () => "" },
    { name: "run_command", description: "", parameters: {}, mutating: true, execute: async () => "" },
  ],
}));
vi.mock("../memory/cognition", () => ({ cognitionToolDefs: () => [{ name: "recall_facts", description: "", parameters: {}, mutating: false, execute: async () => "" }] }));
vi.mock("../platform/platformTools", () => ({ listPlatformTools: mocks.listPlatformTools, runServerChatId: async () => null }));
vi.mock("../host/hostLog", () => ({ hostLog: mocks.log }));
vi.mock("../subagent/subagentTool", () => ({ subagentToolDef: () => ({ name: "spawn_agent", description: "", parameters: {}, mutating: false, execute: async () => "" }) }));
vi.mock("../subagent/subagentFanOutTool", () => ({ subagentFanOutToolDef: () => ({ name: "spawn_agents", description: "", parameters: {}, mutating: false, execute: async () => "" }) }));
vi.mock("../subagent/subagentControlTools", () => ({ subagentControlToolDefs: () => [] }));
vi.mock("../tickets/ticketBranchTool", () => ({ ticketBranchReviewToolDef: () => ({ name: "ticket_branch_review", description: "", parameters: {}, mutating: false, execute: async () => "" }) }));
vi.mock("../context/desktopContext", () => ({ desktopBackedTools: async (tools: unknown) => tools }));
vi.mock("../localResearch/researchPort", () => ({ withLocalResearch: async (tools: unknown) => tools }));

import type * as vscode from "vscode";
import { brainToolCatalog } from "./brainToolCatalog";

const secrets = {} as vscode.SecretStorage;
const names = (tools: readonly { name: string }[]) => tools.map((t) => t.name);

afterEach(() => {
  vi.useRealTimers();
  mocks.listPlatformTools.mockReset();
  mocks.log.mockReset();
});

describe("brainToolCatalog offline", () => {
  it("regression: with the platform catalog rejecting 'fetch failed', the run still gets the local tools, and the reason is reported", async () => {
    mocks.listPlatformTools.mockRejectedValue(new TypeError("fetch failed"));
    const tools = await brainToolCatalog(secrets, "/workspace", 7, undefined, undefined, { memory: true });
    expect(names(tools)).toEqual(expect.arrayContaining(["read_file", "write_file", "run_command", "recall_facts"]));
    expect(tools.some((t) => t.remote)).toBe(false);
    expect(mocks.log).toHaveBeenCalledWith(expect.stringContaining("platform tool catalog unavailable (unreachable: fetch failed); the run gets the local tools only."));
  });

  it("regression: a platform catalog that never answers is cut off at its budget, and the local tools are returned", async () => {
    vi.useFakeTimers();
    mocks.listPlatformTools.mockReturnValue(new Promise(() => undefined));
    const pending = brainToolCatalog(secrets, "/workspace", undefined, undefined, undefined, { memory: true });
    await vi.advanceTimersByTimeAsync(3_100);
    const tools = await pending;
    expect(names(tools)).toEqual(expect.arrayContaining(["read_file", "run_command"]));
    expect(mocks.log).toHaveBeenCalledWith(expect.stringContaining("platform tool catalog did not answer within 3000 ms"));
  });

  it("online, the platform tools are included and nothing is reported", async () => {
    mocks.listPlatformTools.mockResolvedValue([{ name: "list_tasks", description: "", parameters: {}, mutating: false, remote: true, execute: async () => "" }]);
    const tools = await brainToolCatalog(secrets, "/workspace", undefined, undefined, undefined, { memory: true });
    expect(names(tools)).toEqual(expect.arrayContaining(["read_file", "list_tasks"]));
    expect(mocks.log).not.toHaveBeenCalled();
  });
});
