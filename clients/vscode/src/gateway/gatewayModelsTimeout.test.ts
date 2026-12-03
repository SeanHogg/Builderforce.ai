import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ trackReachability: vi.fn(async (request: Promise<Response>) => request) }));

vi.mock("vscode", () => ({
  EventEmitter: class {
    event = () => ({ dispose() {} });
    fire() {}
  },
  workspace: { getConfiguration: () => ({ get: () => undefined }) },
}));
vi.mock("../sync/outboxStorage", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../sync/outboxStorage")>()),
  trackReachability: mocks.trackReachability,
}));

const secrets = { get: async () => "bf_key" } as never;

// A model-list read sits on a run's start path. Offline with dropped packets a bare fetch
// holds the run for undici's 300 s, so the read carries a deadline and reports reachability.
describe("the gateway model-list read fails fast", () => {
  // `gateway` pulls in a large module graph; cold, that first import outlasts a test's 5 s.
  beforeAll(async () => { await import("./gateway"); }, 120_000);
  afterEach(() => {
    vi.unstubAllGlobals();
    mocks.trackReachability.mockClear();
  });

  it("carries a deadline signal and reports through reachability tracking", async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ data: [] }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const { getModels } = await import("./gateway");
    await getModels(secrets, true);
    const [, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(init.signal).toBeInstanceOf(AbortSignal);
    expect(mocks.trackReachability).toHaveBeenCalled();
  });

  it("rejects when the platform cannot be reached", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("fetch failed"); }));
    const { getModels } = await import("./gateway");
    await expect(getModels(secrets, true)).rejects.toThrow("fetch failed");
  });
});
