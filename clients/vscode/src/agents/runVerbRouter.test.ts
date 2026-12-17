import { describe, expect, it, vi } from "vitest";
import { routeRunAutoApprove, routeRunConfirm, routeRunStart, routeRunSteer, routeRunStop } from "./runVerbRouter";

function targets(owns: boolean) {
  const runHost = { start: vi.fn(), stop: vi.fn(), confirm: vi.fn(), setAutoApprove: vi.fn(), steer: vi.fn(), steerTurns: vi.fn() };
  const localAgentRuns = {
    start: vi.fn(async () => undefined),
    stop: vi.fn(() => owns),
    confirm: vi.fn(() => owns),
    setAutoApprove: vi.fn(() => owns),
    owns: vi.fn(() => owns),
    steer: vi.fn(),
  };
  return { runHost: runHost as never, localAgentRuns: localAgentRuns as never, spies: { runHost, localAgentRuns } };
}
const inline = (text: string) => text;

describe("runVerbRouter", () => {
  it("regression: start: EVERY turn — a local-agent one too — opens through the host's one gated door (the executor is chosen behind it)", () => {
    const t = targets(true);
    routeRunStart({ chatId: 1, localAgent: "claude-code" } as never, t);
    routeRunStart({ chatId: 2 } as never, t);
    expect(t.spies.runHost.start).toHaveBeenCalledTimes(2);
    expect(t.spies.localAgentRuns.start).not.toHaveBeenCalled();
  });

  it("rejects a panel start claiming host-only child lineage", () => {
    const t = targets(true);
    routeRunStart({ chatId: 1, child: { lineage: { ownerRunId: "forged" } } } as never, t);
    expect(t.spies.runHost.start).not.toHaveBeenCalled();
  });

  it("start: a run without a numeric chat id goes nowhere", () => {
    const t = targets(false);
    routeRunStart({ chatId: "x" } as never, t);
    routeRunStart(undefined, t);
    expect(t.spies.runHost.start).not.toHaveBeenCalled();
    expect(t.spies.localAgentRuns.start).not.toHaveBeenCalled();
  });

  it("confirm: the runner answers for its chat and the Brain host is left alone", () => {
    const t = targets(true);
    routeRunConfirm(1, true, t);
    expect(t.spies.runHost.confirm).not.toHaveBeenCalled();
  });

  it("regression (RC3): Stop in a chat a local agent is answering reaches BOTH runners — the Brain host's sub-agents stop too", () => {
    const t = targets(true);
    routeRunStop(1, t);
    expect(t.spies.localAgentRuns.stop).toHaveBeenCalledWith(1);
    expect(t.spies.runHost.stop).toHaveBeenCalledWith(1);
    routeRunStop("x", t);
    expect(t.spies.runHost.stop).toHaveBeenCalledOnce();
  });

  it("regression: autoApprove for a chat the runner owns reaches BOTH runners, so Brain sub-agents in that tree get the flip", () => {
    const t = targets(true);
    routeRunAutoApprove(1, true, t);
    expect(t.spies.localAgentRuns.setAutoApprove).toHaveBeenCalledWith(1, true);
    expect(t.spies.runHost.setAutoApprove).toHaveBeenCalledWith(1, true);
    routeRunAutoApprove("x", true, t);
    expect(t.spies.runHost.setAutoApprove).toHaveBeenCalledOnce();
  });

  it("regression: stop / confirm / autoApprove for a chat the runner does not own still go to the Brain host", () => {
    const t = targets(false);
    routeRunStop(1, t);
    routeRunConfirm(1, true, t);
    routeRunAutoApprove(1, true, t);
    expect(t.spies.runHost.stop).toHaveBeenCalledWith(1);
    expect(t.spies.runHost.confirm).toHaveBeenCalledWith(1, true);
    expect(t.spies.runHost.setAutoApprove).toHaveBeenCalledWith(1, true);
  });

  it("regression: typed Stop on ACP reaches the local and kernel executors", () => {
    const t = targets(true);
    routeRunSteer({ chatId: 1, text: "Stop the run" }, t, inline);
    expect(t.spies.localAgentRuns.stop).toHaveBeenCalledWith(1);
    expect(t.spies.runHost.stop).toHaveBeenCalledWith(1);
    expect(t.spies.localAgentRuns.steer).not.toHaveBeenCalled();
  });

  it("steer: a local-agent chat queues on the runner and never reaches the Brain host", () => {
    const t = targets(true);
    routeRunSteer({ chatId: 1, text: "more" }, t, inline);
    expect(t.spies.localAgentRuns.steer).toHaveBeenCalledWith(1, "more");
    expect(t.spies.runHost.steer).not.toHaveBeenCalled();
    expect(t.spies.runHost.steerTurns).not.toHaveBeenCalled();
  });

  it("regression: steer for a non-local chat still goes to the Brain host", () => {
    const t = targets(false);
    routeRunSteer({ chatId: 1, text: "more" }, t, inline);
    expect(t.spies.runHost.steer).toHaveBeenCalledWith(1, "more", undefined);
    expect(t.spies.localAgentRuns.steer).not.toHaveBeenCalled();
  });

  it("works with no local runner configured at all", () => {
    const runHost = { start: vi.fn(), stop: vi.fn(), steer: vi.fn(), steerTurns: vi.fn() };
    routeRunStart({ chatId: 1, localAgent: "x" } as never, { runHost: runHost as never });
    routeRunStop(1, { runHost: runHost as never });
    expect(runHost.start).toHaveBeenCalledOnce();
    expect(runHost.stop).toHaveBeenCalledWith(1);
  });
});
