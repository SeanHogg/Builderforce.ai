import { expect, it, vi } from "vitest";
import { resetBrainRunStore } from "@seanhogg/builderforce-brain-embedded";
import { createBrainRunHost, type BrainRunHostPorts } from "./brainRunHost";
import { transientRunPersistence } from "../native/nativeRunStream";

it("regression: Stop during policy setup skips later steps and saves the Stop span", async () => {
  resetBrainRunStore();
  let entered!: () => void;
  let release!: () => void;
  const waiting = new Promise<void>(resolve => { entered = resolve; });
  const policy = new Promise<[]>(resolve => { release = () => resolve([]); });
  const persistence = transientRunPersistence();
  const saved = vi.spyOn(persistence, "sendMessages");
  const directives = vi.fn();
  const stream = vi.fn();
  const host = createBrainRunHost({
    workspaceRoot: () => "/workspace",
    policyGates: () => { entered(); return policy; },
    directives, stream, persistence, labels: {}, tools: async () => [],
  } as unknown as BrainRunHostPorts);
  try {
    const run = host.start({ chatId: 207, systemPrompt: "system", userTurn: "hello", autoApprove: true, evermind: false }, "test-stop");
    await waiting;
    host.stop(207);
    release();
    await run;
    expect(directives).not.toHaveBeenCalled();
    expect(stream).not.toHaveBeenCalled();
    const rows = saved.mock.calls.flatMap(([, messages]) => messages);
    expect(rows.some(row => row.metadata?.includes('"operation":"user_stop"'))).toBe(true);
  } finally {
    host.dispose();
  }
});
