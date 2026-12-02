import { beforeEach, describe, expect, it, vi } from "vitest";
import type { EventFrame } from "../gateway/protocol/index.js";
import { logWarn } from "../logger.js";
import { AcpRelayChannels } from "./relay-channels.js";
import { ACP_RELAY_FRAME } from "./relay-stream.js";

type FakeAgent = {
  start: ReturnType<typeof vi.fn>;
  handleGatewayEvent: ReturnType<typeof vi.fn>;
  handleGatewayReconnect: ReturnType<typeof vi.fn>;
  handleGatewayDisconnect: ReturnType<typeof vi.fn>;
};

const agents = vi.hoisted(() => [] as FakeAgent[]);

vi.mock("../logger.js", () => ({ logDebug: vi.fn(), logWarn: vi.fn() }));

vi.mock("./translator.js", () => ({
  AcpGatewayAgent: class {
    start = vi.fn();
    handleGatewayEvent = vi.fn(async () => {});
    handleGatewayReconnect = vi.fn();
    handleGatewayDisconnect = vi.fn();
    initialize = vi.fn(async () => ({ protocolVersion: 1, agentCapabilities: {}, authMethods: [] }));
    constructor() {
      agents.push(this);
    }
  },
}));

const initialize = (id: number) => ({ jsonrpc: "2.0", id, method: "initialize", params: { protocolVersion: 1 } });
const frame = (channelId: unknown, payload: unknown = initialize(1)) => ({ type: ACP_RELAY_FRAME, channelId, payload });

function setup(maxChannels?: number) {
  const send = vi.fn();
  const channels = new AcpRelayChannels({ gateway: {} as never, send, maxChannels });
  return { channels, send };
}

describe("AcpRelayChannels", () => {
  beforeEach(() => {
    agents.length = 0;
    vi.mocked(logWarn).mockClear();
  });

  it("creates a channel lazily on its first frame and answers on that channel", async () => {
    const { channels, send } = setup();
    expect(channels.size).toBe(0);

    channels.handleFrame(frame("channel-a1"));
    channels.handleFrame(frame("channel-a1", initialize(2)));

    expect(channels.size).toBe(1);
    expect(agents).toHaveLength(1);
    expect(agents[0].start).toHaveBeenCalledOnce();
    await vi.waitFor(() => expect(send).toHaveBeenCalledTimes(2));
    expect(send).toHaveBeenCalledWith({
      type: ACP_RELAY_FRAME,
      channelId: "channel-a1",
      payload: expect.objectContaining({ jsonrpc: "2.0", id: 1, result: expect.objectContaining({ protocolVersion: 1 }) }),
    });
  });

  it.each([undefined, 42, "short", "has space!", "x".repeat(65), "../etc/passwd"])(
    "ignores channelId %j",
    (channelId) => {
      const { channels } = setup();
      channels.handleFrame(frame(channelId));
      expect(channels.size).toBe(0);
    },
  );

  it("ignores frames of another type or without a JSON-RPC payload", () => {
    const { channels } = setup();
    channels.handleFrame(null);
    channels.handleFrame({ type: "rpc.call", channelId: "channel-a1", payload: initialize(1) });
    channels.handleFrame(frame("channel-a1", { method: "initialize" }));
    expect(channels.size).toBe(0);
  });

  it("closes the least recently active channel past maxChannels", () => {
    const { channels } = setup(2);
    channels.handleFrame(frame("channel-a1"));
    channels.handleFrame(frame("channel-b2"));
    channels.handleFrame(frame("channel-a1", initialize(2)));
    channels.handleFrame(frame("channel-c3"));

    expect(channels.size).toBe(2);
    const [a, b] = agents;
    expect(b.handleGatewayDisconnect).toHaveBeenCalledOnce();
    expect(a.handleGatewayDisconnect).not.toHaveBeenCalled();
    expect(logWarn).toHaveBeenCalledWith(expect.stringContaining("channel-b2"));

    channels.handleGatewayReconnect();
    expect(b.handleGatewayReconnect).not.toHaveBeenCalled();
  });

  it("fans gateway events and connection changes out to every channel", async () => {
    const { channels } = setup();
    channels.handleFrame(frame("channel-a1"));
    channels.handleFrame(frame("channel-b2"));
    const evt = { type: "event", event: "chat", payload: {} } as EventFrame;
    agents[1].handleGatewayEvent.mockRejectedValueOnce(new Error("boom"));

    channels.handleGatewayEvent(evt);
    channels.handleGatewayReconnect();
    channels.handleGatewayDisconnect("1006: gone");

    for (const agent of agents) {
      expect(agent.handleGatewayEvent).toHaveBeenCalledWith(evt);
      expect(agent.handleGatewayReconnect).toHaveBeenCalledOnce();
      expect(agent.handleGatewayDisconnect).toHaveBeenCalledWith("1006: gone");
    }
    await vi.waitFor(() => expect(logWarn).toHaveBeenCalledWith(expect.stringContaining("boom")));
  });

  it("closes every channel on closeAll", () => {
    const { channels } = setup();
    channels.handleFrame(frame("channel-a1"));
    channels.handleFrame(frame("channel-b2"));
    channels.closeAll();
    expect(channels.size).toBe(0);
    for (const agent of agents) {
      expect(agent.handleGatewayDisconnect).toHaveBeenCalledOnce();
    }
  });

  it("rejects a non-positive maxChannels", () => {
    expect(() => setup(0)).toThrow(RangeError);
  });
});
