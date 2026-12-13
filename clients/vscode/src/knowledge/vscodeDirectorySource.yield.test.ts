import { describe, expect, it, vi } from "vitest";
import { eventLoopYield, withEventLoopYield } from "./vscodeDirectorySource";
import { yieldToEventLoop, type FsDirectorySource } from "@builderforce/agent-tools/knowledge";

describe("withEventLoopYield", () => {
  it("regression: a large listing yields to the event loop more than once (one slice per 250 files)", async () => {
    const source = { async *list() { for (let i = 0; i < 1000; i++) yield { path: `f${i}`, hash: "h", size: 1 }; } } as unknown as FsDirectorySource;
    const yielded = vi.fn(async () => undefined);
    let count = 0;
    for await (const _ of withEventLoopYield(source, 250, yielded).list()) count++;
    expect(count).toBe(1000);
    expect(yielded.mock.calls.length).toBeGreaterThan(1);
  });

  it("uses the ONE shared yield helper", () => {
    expect(eventLoopYield).toBe(yieldToEventLoop);
  });
});
