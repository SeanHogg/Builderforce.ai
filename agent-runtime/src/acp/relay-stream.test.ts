import type { AnyMessage } from "@agentclientprotocol/sdk";
import { describe, expect, it, vi } from "vitest";
import { ACP_RELAY_FRAME, createAcpRelayStream, type AcpRelayFrame } from "./relay-stream.js";

const request: AnyMessage = { jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: 1 } };

describe("createAcpRelayStream", () => {
  it("round-trips JSON-RPC messages through relay frames", async () => {
    const sent: AcpRelayFrame[] = [];
    const relay = createAcpRelayStream((frame) => sent.push(frame), "chan-0001");

    relay.push(request);
    const reader = relay.stream.readable.getReader();
    await expect(reader.read()).resolves.toEqual({ value: request, done: false });

    const response: AnyMessage = { jsonrpc: "2.0", id: 1, result: { ok: true } };
    const writer = relay.stream.writable.getWriter();
    await writer.write(response);
    expect(sent).toEqual([{ type: ACP_RELAY_FRAME, channelId: "chan-0001", payload: response }]);
  });

  it("drops payloads that are not JSON-RPC 2.0 objects", async () => {
    const relay = createAcpRelayStream(vi.fn(), "chan-0001");
    for (const junk of [null, "x", 42, [request], { id: 1, method: "m" }, { jsonrpc: "1.0", method: "m" }]) {
      relay.push(junk);
    }
    relay.push(request);
    relay.close();

    const reader = relay.stream.readable.getReader();
    await expect(reader.read()).resolves.toEqual({ value: request, done: false });
    await expect(reader.read()).resolves.toEqual({ value: undefined, done: true });
  });

  it("ignores input and refuses output once closed", async () => {
    const send = vi.fn();
    const relay = createAcpRelayStream(send, "chan-0001");
    relay.close();
    relay.push(request);

    await expect(relay.stream.readable.getReader().read()).resolves.toEqual({ value: undefined, done: true });
    await expect(relay.stream.writable.getWriter().write(request)).rejects.toThrow(/closed/);
    expect(send).not.toHaveBeenCalled();
  });
});
