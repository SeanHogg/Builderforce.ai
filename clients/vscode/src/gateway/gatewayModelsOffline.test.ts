import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ log: vi.fn(), trackReachability: vi.fn(async (request: Promise<Response>) => request) }));

vi.mock("vscode", () => ({
  EventEmitter: class {
    event = () => ({ dispose() {} });
    fire() {}
  },
  workspace: { getConfiguration: () => ({ get: () => undefined }) },
}));
vi.mock("../host/hostLog", () => ({ hostLog: mocks.log }));
vi.mock("../sync/outboxStorage", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../sync/outboxStorage")>()),
  trackReachability: mocks.trackReachability,
}));

const secrets = { get: async () => "bf_key" } as never;

describe("the model list when BuilderForce cannot be reached", () => {
  beforeAll(async () => { await import("./gateway"); }, 120_000);
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
    mocks.log.mockClear();
  });

  it("regression: an unreachable read answers from the last-known list (however old) and says so in the log", async () => {
    vi.useFakeTimers();
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ data: [{ id: "known-model" }] }), { status: 200 })));
    const { getModels } = await import("./gateway");
    const known = await getModels(secrets, true);
    vi.setSystemTime(Date.now() + 60 * 60_000); // far past the cache TTL
    vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("fetch failed"); }));
    await expect(getModels(secrets, false, 3_000)).resolves.toBe(known);
    expect(mocks.log).toHaveBeenCalledWith(expect.stringContaining("model list unreachable (fetch failed)"));
  });

  it("the read is given the caller's shorter budget", async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ data: [] }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const timeout = vi.spyOn(AbortSignal, "timeout");
    const { getModels } = await import("./gateway");
    await getModels(secrets, true, 3_000);
    expect(timeout).toHaveBeenCalledWith(3_000);
    timeout.mockRestore();
  });

  it("a refusal is not papered over by the last-known list", async () => {
    vi.useFakeTimers();
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ data: [{ id: "known-model" }] }), { status: 200 })));
    const { getModels } = await import("./gateway");
    await getModels(secrets, true);
    vi.setSystemTime(Date.now() + 60 * 60_000);
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 403 })));
    await expect(getModels(secrets, false, 3_000)).rejects.toThrow("models_failed_403");
  });
});
