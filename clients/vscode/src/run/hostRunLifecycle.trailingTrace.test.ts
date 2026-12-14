import { expect, it, vi } from "vitest";
import { createHostRunLifecycle, type HostRunLifecycleDeps, type RunOutcomeSnapshot } from "./hostRunLifecycle";

it("regression: a coalesced checkpoint finishing in the next turn uses the settled run's trace", async () => {
  let unlock!: () => void;
  const first = new Promise<void>(resolve => { unlock = resolve; });
  let done!: () => void;
  const terminal = new Promise<void>(resolve => { done = resolve; });
  type Checkpoint = Parameters<HostRunLifecycleDeps["recovery"]["recordCheckpoint"]>[0];
  const writes: Checkpoint[] = [];
  const time = new Date("2026-12-13T00:00:00.000Z");
  const trace = (path: string): RunOutcomeSnapshot => ({ error: "", trace: [{
    ts: time.toISOString(), label: "read_file", category: "tool", args: { path },
  }] });
  let snapshot = trace("first.ts");
  const lifecycle = createHostRunLifecycle({
    recovery: {
      recordStarted: async () => undefined, recordHeld: async () => undefined, recordFinished: async () => undefined,
      recordCheckpoint: async args => { writes.push(args); if (writes.length === 1) await first; },
    },
    log: vi.fn(), snapshot: () => snapshot, now: () => time, onTerminal: () => done(),
  });
  lifecycle.started(1, "a");
  const step = { type: "run.tool" as const, chatId: 1, name: "read_file", mutating: false, remote: false, ok: true };
  lifecycle.sink.post(step);
  lifecycle.sink.post(step);
  lifecycle.sink.post({ type: "run.settled", chatId: 1 });
  lifecycle.started(1, "b");
  snapshot = trace("next.ts");
  unlock();
  await terminal;
  expect(writes[1]?.runId).toBe("a");
  expect(JSON.stringify(writes[1]?.state)).toContain("first.ts");
  expect(JSON.stringify(writes[1]?.state)).not.toContain("next.ts");
});
