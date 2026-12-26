import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  callGateway: vi.fn(async (_opts: Record<string, unknown>) => ({ ok: true })),
  withProgress: vi.fn(async (_opts: unknown, fn: () => Promise<unknown>) => await fn()),
}));

vi.mock("../gateway/call.js", () => ({
  callGateway: mocks.callGateway,
  randomIdempotencyKey: () => "key",
}));
vi.mock("./progress.js", () => ({ withProgress: mocks.withProgress }));

const { createGatewayCaller } = await import("./gateway-caller.js");
const { callGatewayFromCli } = await import("./gateway-rpc.js");
const { callGatewayCli } = await import("./gateway-cli/call.js");
const { callGatewayCli: callNodesGateway } = await import("./nodes-cli/rpc.js");

describe("createGatewayCaller", () => {
  beforeEach(() => {
    mocks.callGateway.mockClear();
    mocks.withProgress.mockClear();
  });

  it("forwards the connection options and labels the progress line", async () => {
    const call = createGatewayCaller("Devices");
    await call(
      "device.pair.list",
      { url: "ws://host", token: "t", password: "p", timeout: "5000" },
      { a: 1 },
    );
    expect(mocks.withProgress.mock.calls[0]?.[0]).toEqual({
      label: "Devices device.pair.list",
      indeterminate: true,
      enabled: true,
    });
    expect(mocks.callGateway).toHaveBeenCalledWith(
      expect.objectContaining({
        url: "ws://host",
        token: "t",
        password: "p",
        method: "device.pair.list",
        params: { a: 1 },
        timeoutMs: 5000,
      }),
    );
  });

  it("defaults to ten seconds and hides progress for JSON output unless overridden", async () => {
    const call = createGatewayCaller("Gateway");
    await call("health", { json: true });
    expect(mocks.callGateway.mock.calls[0]?.[0]).toMatchObject({ timeoutMs: 10_000 });
    expect(mocks.withProgress.mock.calls[0]?.[0]).toMatchObject({ enabled: false });
    await call("health", { json: true }, undefined, { progress: true });
    expect(mocks.withProgress.mock.calls[1]?.[0]).toMatchObject({ enabled: true });
  });

  it("regression: overrides win over the parsed options", async () => {
    await callGatewayFromCli("wake", { expectFinal: true }, {}, { expectFinal: false });
    expect(mocks.callGateway.mock.calls[0]?.[0]).toMatchObject({ expectFinal: false });
    await callGatewayCli("agent", { expectFinal: true });
    expect(mocks.callGateway.mock.calls[1]?.[0]).toMatchObject({ expectFinal: true });
  });

  it("regression: nodes calls keep their label and transport timeout override", async () => {
    await callNodesGateway("node.invoke", { timeout: "35000" }, {}, { transportTimeoutMs: 130_000 });
    expect(mocks.withProgress.mock.calls[0]?.[0]).toMatchObject({ label: "Nodes node.invoke" });
    expect(mocks.callGateway.mock.calls[0]?.[0]).toMatchObject({ timeoutMs: 130_000 });
  });
});
