import { expect, it, vi } from "vitest";
import { createBrainRunHost } from "./brainRunHost";
import { freshChatId, ports, start } from "./brainRunHostTestKit";

it("regression: setup takes gates plus the longest branch on a controlled clock", async () => {
  vi.useFakeTimers();
  const delay = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));
  let readyAt: number | undefined;
  const host = createBrainRunHost({
    ...ports({
      script: [{ text: "ok" }],
      policyGates: async () => { await delay(10); return []; },
      directives: async () => { await delay(15); return undefined; },
      grounding: async () => { await delay(25); return undefined; },
      chatIdentity: async () => { await delay(45); return { serverChatId: 99 }; },
      modelChoice: async () => { await delay(20); return {}; },
      // The memory port is bound when the completed setup becomes the run request.
      evermind: () => { readyAt = Date.now(); return undefined; },
    }),
    tools: async () => { await delay(35); return []; },
  });
  try {
    const began = Date.now();
    const running = start(freshChatId(), host, { evermind: true, projectId: 1 });
    await vi.advanceTimersByTimeAsync(200);
    await running;
    expect(readyAt! - began).toBe(10 + Math.max(15 + 35, 25, 45, 20));
  } finally {
    host.dispose();
    vi.useRealTimers();
  }
});
