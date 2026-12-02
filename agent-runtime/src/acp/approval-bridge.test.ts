import type { RequestPermissionResponse } from "@agentclientprotocol/sdk";
import { describe, expect, it, vi } from "vitest";
import { AcpApprovalBridge } from "./approval-bridge.js";

const payload = {
  id: "ap1",
  request: { command: "ls", cwd: "/tmp", sessionKey: "acp:s1" },
};

function setup(res: RequestPermissionResponse, resolveError?: Error) {
  const requestPermission = vi.fn(async () => res);
  const request = vi.fn(async () => {
    if (resolveError) {
      throw resolveError;
    }
    return {};
  });
  const bridge = new AcpApprovalBridge({
    connection: { requestPermission },
    gateway: { request } as never,
    resolveSessionId: (key) => (key === "acp:s1" ? "s1" : undefined),
    log: () => {},
  });
  return { bridge, requestPermission, request };
}

const selected = (optionId: string): RequestPermissionResponse => ({
  outcome: { outcome: "selected", optionId },
});

describe("AcpApprovalBridge", () => {
  it("ignores approvals for foreign sessions", async () => {
    const { bridge, requestPermission } = setup(selected("allow-once"));
    await bridge.handleRequested({ ...payload, request: { ...payload.request, sessionKey: "other" } });
    expect(requestPermission).not.toHaveBeenCalled();
  });

  it("resolves with the selected decision", async () => {
    const { bridge, request } = setup(selected("allow-once"));
    await bridge.handleRequested(payload);
    expect(request).toHaveBeenCalledWith("exec.approval.resolve", {
      id: "ap1",
      decision: "allow-once",
    });
  });

  it("leaves the approval open when cancelled", async () => {
    const { bridge, request } = setup({ outcome: { outcome: "cancelled" } });
    await bridge.handleRequested(payload);
    expect(request).not.toHaveBeenCalled();
  });

  it("does not resolve unknown option ids", async () => {
    const { bridge, request } = setup(selected("bogus"));
    await bridge.handleRequested(payload);
    expect(request).not.toHaveBeenCalled();
  });

  it("tolerates losing the race to another surface", async () => {
    const { bridge } = setup(selected("deny"), new Error("unknown approval id"));
    await expect(bridge.handleRequested(payload)).resolves.toBeUndefined();
  });

  it("rethrows other resolve errors", async () => {
    const { bridge } = setup(selected("deny"), new Error("boom"));
    await expect(bridge.handleRequested(payload)).rejects.toThrow("boom");
  });

  it("ignores malformed payloads", async () => {
    const { bridge, requestPermission } = setup(selected("allow-once"));
    await bridge.handleRequested({ id: "ap1", request: { command: "ls" } });
    expect(requestPermission).not.toHaveBeenCalled();
  });
});
