import { describe, expect, it, vi } from "vitest";
import type { RunLineage } from "@seanhogg/builderforce-brain-embedded";
import { createChildRunHost, type ChildRunHostDeps, type RunSpec } from "./childRunHost";
import type { ChildRuns } from "./childRuns";

/** A sub-agent that named an installed local agent runs ON it, not as a clone of its owner. */

const OWNER = { key: 7, rootChatId: 7, name: "Ada", depth: 0 };
const OWNER_SPEC = { chatId: 7, systemPrompt: "base", userTurn: "go", projectId: 3, chatMode: "work", autoApprove: false } as unknown as RunSpec;
const LINEAGE = { depth: 1, handle: "a1", label: "port it", agent: { name: "Codex" } } as unknown as RunLineage;
const REQ = { label: "port it", task: "port the auth middleware", role: "code", runtime: { agentId: "codex", label: "Codex" } };

function host(startLocalAgent?: ChildRunHostDeps["startLocalAgent"]) {
  const start = vi.fn(async () => undefined);
  const deps: ChildRunHostDeps = {
    registry: {} as ChildRuns,
    specOf: (key) => (key === OWNER.key ? OWNER_SPEC : undefined),
    start,
    wakeFailed: vi.fn(),
    isBusy: () => false,
    autoApproveOf: () => true,
    persistence: {} as ChildRunHostDeps["persistence"],
    announce: vi.fn(),
    ...(startLocalAgent ? { startLocalAgent } : {}),
  };
  return { childHost: createChildRunHost(deps), start };
}

describe("createChildRunHost — a child on a local agent", () => {
  it("starts the child on the named local agent instead of a clone run", async () => {
    const startLocalAgent = vi.fn(async () => undefined);
    const { childHost, start } = host(startLocalAgent);
    await childHost.startChild(42, LINEAGE, OWNER, REQ);
    expect(start).not.toHaveBeenCalled();
    expect(startLocalAgent).toHaveBeenCalledWith(expect.objectContaining({ chatId: 42, localAgent: "codex", autoApprove: true, projectId: 3,
      userTurn: expect.stringContaining("You are a sub-agent spawned by Ada") }));
  });

  it("marks a slice whose role does not change files read-only, and leaves a code slice editable", async () => {
    const startLocalAgent = vi.fn(async () => undefined);
    const { childHost } = host(startLocalAgent);
    await childHost.startChild(42, LINEAGE, OWNER, { ...REQ, role: "review" });
    expect(startLocalAgent).toHaveBeenLastCalledWith(expect.objectContaining({ child: expect.objectContaining({ readOnly: true }) }));
    await childHost.startChild(43, LINEAGE, OWNER, REQ);
    expect(startLocalAgent).toHaveBeenLastCalledWith(expect.objectContaining({ child: expect.not.objectContaining({ readOnly: true }) }));
  });

  it("rejects with the agent's failure, and a report-now turn does nothing for that child", async () => {
    const { childHost, start } = host(async () => "Codex is not signed in");
    await expect(childHost.startChild(42, LINEAGE, OWNER, REQ)).rejects.toThrow("Codex is not signed in");
    await expect(childHost.resumeChild!(42, "report now")).resolves.toBeUndefined();
    expect(start).not.toHaveBeenCalled();
  });

  it("runs a clone when the host cannot start a local agent", async () => {
    const { childHost, start } = host();
    await childHost.startChild(42, LINEAGE, OWNER, REQ);
    expect(start).toHaveBeenCalledWith(expect.objectContaining({ chatId: 42 }));
  });
});
