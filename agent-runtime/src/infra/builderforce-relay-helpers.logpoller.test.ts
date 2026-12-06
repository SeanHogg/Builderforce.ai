import { afterEach, describe, expect, it, vi } from "vitest";
import { RelayLogPoller } from "./builderforce-relay-helpers.js";

afterEach(() => vi.useRealTimers());

describe("RelayLogPoller", () => {
  it("regression: clear() (called on upstream close) stops polling the gateway", async () => {
    vi.useFakeTimers();
    const request = vi.fn(async () => ({ lines: [], cursor: 1 }));
    const poller = new RelayLogPoller(() => ({ request }) as never, vi.fn());
    poller.start();
    await vi.advanceTimersByTimeAsync(4_100);
    const callsWhileOpen = request.mock.calls.length;
    expect(callsWhileOpen).toBeGreaterThan(1);
    poller.clear();
    await vi.advanceTimersByTimeAsync(10_000);
    expect(request.mock.calls.length).toBe(callsWhileOpen);
  });
});
