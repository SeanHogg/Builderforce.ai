import { describe, expect, it, vi } from "vitest";
import { gateStarts, HostStartSetupError } from "./hostStartGate";

// A Stop that landed while the editor's start captured its change-set baseline (before the
// host claimed the chat) was dropped by the host, and the run started anyway.

function setup() {
  const calls: string[] = [];
  const host = {
    start: vi.fn(async () => void calls.push("start")),
    stop: vi.fn((key: number) => void calls.push(`stop ${key}`)),
    steer: vi.fn((key: number, text: string) => void calls.push(`steer ${key} ${text}`)),
    steerTurns: vi.fn((key: number, turns: readonly { text: string }[]) => void calls.push(`steerTurns ${key} ${turns.map((t) => t.text).join("|")}`)),
  };
  let release!: () => void;
  const baseline = new Promise<void>((res) => (release = res));
  const gated = gateStarts(host, async (_payload, start) => {
    await baseline;
    await start();
  });
  return { calls, gated, host, release };
}

const payload = { chatId: 7 } as Parameters<ReturnType<typeof gateStarts>["start"]>[0];

describe("gateStarts", () => {
  it("forwards the execution ID allocated during baseline capture", async () => {
    const { host } = setup();
    const gated = gateStarts(host, async (_payload, start) => start("host-run:7:fixed"));

    await gated.start(payload);

    expect(host.start).toHaveBeenCalledWith(payload, "host-run:7:fixed");
  });

  it("identifies a failed pre-start as replayable unless Stop was requested", async () => {
    const { calls, gated: host, release } = setup();
    release();
    const beforeStart = gateStarts(host, async () => { throw new Error("capture failed"); });
    await expect(beforeStart.start(payload)).rejects.toMatchObject({ message: "capture failed", stopped: false });
    const stopped = beforeStart.start(payload);
    beforeStart.stop(7);
    await expect(stopped).rejects.toMatchObject({ message: "capture failed", stopped: true });
    await expect(beforeStart.start(payload)).rejects.toMatchObject({ stopped: false });
    expect(calls).toEqual(["stop 7"]);

    const afterStart = gateStarts(host, async (_payload, start) => {
      await start();
      throw new Error("finalization failed");
    });
    await expect(afterStart.start(payload)).rejects.not.toBeInstanceOf(HostStartSetupError);
    expect(calls).toEqual(["stop 7", "start"]);
  });
  it("hands a Stop asked during the baseline to the host once it has the chat", async () => {
    const { calls, gated, release } = setup();
    const started = gated.start(payload);
    gated.stop(7);
    release();
    await started;
    expect(calls).toEqual(["stop 7", "start", "stop 7"]);
  });

  it("regression: every pending start receives the Stop, including a local agent child", async () => {
    const { host } = setup();
    const agent = { label: "local-agent:codex", start: vi.fn(async () => {}), stop: vi.fn() };
    let open!: () => void;
    const baseline = new Promise<void>(resolve => { open = resolve; });
    const resolveAgent = vi.fn(() => agent);
    const gate = gateStarts(host, async (_payload, start) => { await baseline; await start(); }, resolveAgent);
    const starts = [gate.start(payload), gate.start({ ...payload, localAgent: "codex" })];
    expect(resolveAgent).not.toHaveBeenCalled();
    gate.holdStop(payload.chatId);
    open();
    await Promise.all(starts);
    expect(host.stop).toHaveBeenCalledWith(payload.chatId);
    expect(agent.stop).toHaveBeenCalledWith(payload.chatId);
  });

  it("regression: failed setup releases a pending Stop latency measurement", async () => {
    const { host } = setup();
    const settled = vi.fn();
    const gate = gateStarts({ ...host, gateSettled: settled }, async () => { throw new Error("capture failed"); });
    const run = gate.start(payload);
    expect(gate.startPending(payload.chatId)).toBe(true);
    gate.stop(payload.chatId);
    await expect(run).rejects.toMatchObject({ stopped: true });
    expect(gate.startPending(payload.chatId)).toBe(false);
    expect(settled).toHaveBeenCalledOnce();
  });

  it("holds a typed stop the same way, and leaves other words alone", async () => {
    const { calls, gated, release } = setup();
    const started = gated.start(payload);
    gated.steer(7, "keep going");
    gated.steer(7, "Stop the run");
    release();
    await started;
    expect(calls).toEqual(["steer 7 keep going", "steer 7 Stop the run", "start", "stop 7"]);
  });

  it("holds a typed stop among SEVERAL turns the same way", async () => {
    const { calls, gated, release } = setup();
    const started = gated.start(payload);
    gated.steerTurns(7, [{ text: "keep going", eventKey: "k1" }, { text: "Stop the run", eventKey: "k2" }]);
    release();
    await started;
    expect(calls).toEqual(["steerTurns 7 keep going|Stop the run", "start", "stop 7"]);
  });

  it("does not stop a run nobody asked to stop, or another chat", async () => {
    const { calls, gated, release } = setup();
    const started = gated.start(payload);
    gated.stop(8);
    release();
    await started;
    expect(calls).toEqual(["stop 8", "start"]);
    gated.stop(7);
    expect(calls).toEqual(["stop 8", "start", "stop 7"]);
  });
});
