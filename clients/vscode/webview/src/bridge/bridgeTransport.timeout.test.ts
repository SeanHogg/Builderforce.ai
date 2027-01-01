import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { isRequestTimeout } from "./requestTimeout";

/**
 * The bridge request's per-call timeout (`BridgeRequestOptions.timeoutMs`): a request whose host
 * job legitimately outruns the shared five-minute budget — `modelStudio.localEval`, a 50-row ×
 * 4-arm evaluation on a CPU — waits on its own budget, while every other request keeps the shared
 * one and an answered request resolves exactly as before.
 */

type Listener = (e: { data: unknown }) => void;
let listeners: Listener[];
let posted: Array<Record<string, unknown>>;

const fromHost = (frame: Record<string, unknown>): void => {
  for (const listener of listeners) listener({ data: frame });
};

const SHARED_MS = 300_000;
const LONG_MS = 30 * 60_000;

beforeEach(() => {
  listeners = [];
  posted = [];
  vi.resetModules();
  vi.useFakeTimers();
  const stub = {
    addEventListener: (type: string, cb: Listener) => { if (type === "message") listeners.push(cb); },
    removeEventListener: () => {},
  };
  (globalThis as Record<string, unknown>).window = stub;
  (globalThis as Record<string, unknown>).addEventListener = stub.addEventListener;
  (globalThis as Record<string, unknown>).acquireVsCodeApi = () => ({
    postMessage: (msg: unknown) => { posted.push(msg as Record<string, unknown>); },
    getState: () => undefined,
    setState: () => {},
  });
});

afterEach(() => {
  vi.useRealTimers();
});

const lastRequestId = (): string => posted.at(-1)!.id as string;

describe("the bridge request timeout", () => {
  it("rejects an unanswered request at the shared budget when no option overrides it", async () => {
    const { request } = await import("./bridgeTransport");
    const pending = request("token.refresh");
    const settled = vi.fn();
    void pending.then(settled, settled);
    await vi.advanceTimersByTimeAsync(SHARED_MS - 1);
    expect(settled).not.toHaveBeenCalled();
    const rejection = expect(pending).rejects.toSatisfy(isRequestTimeout);
    await vi.advanceTimersByTimeAsync(1);
    await rejection;
  });

  it("a request with its own timeout is still pending past the shared budget and rejects at its own", async () => {
    const { request } = await import("./bridgeTransport");
    const pending = request("modelStudio.localEval", { request: { jobId: "job-1" } }, { timeoutMs: LONG_MS });
    const settled = vi.fn();
    void pending.then(settled, settled);
    // The host is still scoring at the shared budget — no rejection, no leaked settle.
    await vi.advanceTimersByTimeAsync(SHARED_MS);
    expect(settled).not.toHaveBeenCalled();
    const rejection = expect(pending).rejects.toSatisfy(isRequestTimeout);
    await vi.advanceTimersByTimeAsync(LONG_MS - SHARED_MS);
    await rejection;
  });

  it("the host's answer resolves the same with the option as without it — however long it took", async () => {
    const { request } = await import("./bridgeTransport");
    const outcome = { ok: false, code: "engine_unavailable" };
    const pending = request("modelStudio.localEval", { request: { jobId: "job-1" } }, { timeoutMs: LONG_MS });
    // The answer lands past the shared budget, inside the request's own: the outcome, untouched.
    await vi.advanceTimersByTimeAsync(20 * 60_000);
    fromHost({ type: "response", id: lastRequestId(), ok: true, result: outcome });
    await expect(pending).resolves.toBe(outcome);

    const plain = request("modelStudio.localEval", { request: { jobId: "job-2" } });
    fromHost({ type: "response", id: lastRequestId(), ok: true, result: outcome });
    await expect(plain).resolves.toBe(outcome);
  });

  it("a host refusal is the same error with the option as without it", async () => {
    const { request } = await import("./bridgeTransport");
    const pending = request("modelStudio.localEval", { request: { jobId: "job-1" } }, { timeoutMs: LONG_MS });
    fromHost({ type: "response", id: lastRequestId(), ok: false, error: "host said no" });
    await expect(pending).rejects.toThrow("host said no");
  });
});
