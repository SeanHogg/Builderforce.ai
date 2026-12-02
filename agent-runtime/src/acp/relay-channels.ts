import { AgentSideConnection } from "@agentclientprotocol/sdk";
import type { GatewayClient } from "../gateway/client.js";
import type { EventFrame } from "../gateway/protocol/index.js";
import { logDebug, logWarn } from "../logger.js";
import {
  ACP_RELAY_FRAME,
  createAcpRelayStream,
  isJsonRpcMessage,
  type AcpRelayFrame,
  type AcpRelayStream,
} from "./relay-stream.js";
import { AcpGatewayAgent } from "./translator.js";
import type { AcpServerOptions } from "./types.js";

/** Browser-chosen channel ids: opaque, URL-safe, bounded so they cannot bloat logs or maps. */
export const ACP_RELAY_CHANNEL_ID = /^[A-Za-z0-9_-]{8,64}$/;
export const DEFAULT_MAX_ACP_RELAY_CHANNELS = 8;
const LOG_PREFIX = "[acp-relay]";
const CHANNEL_CLOSED_REASON = "ACP relay channel closed";

type Channel = { relay: AcpRelayStream; agent: AcpGatewayAgent };

export type AcpRelayChannelsDeps = {
  gateway: GatewayClient;
  send: (frame: AcpRelayFrame) => void;
  opts?: AcpServerOptions;
  /** Live channels kept before the least recently active one is closed. */
  maxChannels?: number;
};

/**
 * One ACP agent per browser channel, multiplexed over the agent-host relay socket.
 * Each channel is the same {@link AcpGatewayAgent} the stdio server runs, wired to the
 * relay's existing gateway client — the relay grants no authority it did not already have.
 */
export class AcpRelayChannels {
  /** Insertion order is activity order: a channel is re-inserted on every inbound frame. */
  private readonly channels = new Map<string, Channel>();
  private readonly maxChannels: number;

  constructor(private readonly deps: AcpRelayChannelsDeps) {
    const max = deps.maxChannels ?? DEFAULT_MAX_ACP_RELAY_CHANNELS;
    if (!Number.isInteger(max) || max < 1) {
      throw new RangeError(`maxChannels must be a positive integer, got ${String(max)}`);
    }
    this.maxChannels = max;
  }

  get size(): number {
    return this.channels.size;
  }

  handleFrame(frame: unknown): void {
    if (typeof frame !== "object" || frame === null || (frame as { type?: unknown }).type !== ACP_RELAY_FRAME) {
      logDebug(`${LOG_PREFIX} ignored frame that is not ${ACP_RELAY_FRAME}`);
      return;
    }
    const { channelId, payload } = frame as { channelId?: unknown; payload?: unknown };
    if (typeof channelId !== "string" || !ACP_RELAY_CHANNEL_ID.test(channelId)) {
      logDebug(`${LOG_PREFIX} ignored frame with an invalid channelId`);
      return;
    }
    if (!isJsonRpcMessage(payload)) {
      logDebug(`${LOG_PREFIX} ignored non-JSON-RPC payload on channel ${channelId}`);
      return;
    }
    const channel = this.channels.get(channelId) ?? this.open(channelId);
    this.channels.delete(channelId);
    this.channels.set(channelId, channel);
    channel.relay.push(payload);
  }

  handleGatewayEvent(evt: EventFrame): void {
    for (const [channelId, { agent }] of this.channels) {
      agent.handleGatewayEvent(evt).catch((err: unknown) => {
        logWarn(`${LOG_PREFIX} channel ${channelId} failed to handle ${evt.event}: ${String(err)}`);
      });
    }
  }

  handleGatewayReconnect(): void {
    for (const { agent } of this.channels.values()) {
      agent.handleGatewayReconnect();
    }
  }

  handleGatewayDisconnect(reason: string): void {
    for (const { agent } of this.channels.values()) {
      agent.handleGatewayDisconnect(reason);
    }
  }

  closeAll(): void {
    for (const channelId of [...this.channels.keys()]) {
      this.close(channelId);
    }
  }

  private open(channelId: string): Channel {
    while (this.channels.size >= this.maxChannels) {
      const oldest = this.channels.keys().next().value as string;
      logWarn(`${LOG_PREFIX} channel limit ${this.maxChannels} reached; closing least recently active channel ${oldest}`);
      this.close(oldest);
    }
    const relay = createAcpRelayStream(this.deps.send, channelId);
    let agent!: AcpGatewayAgent;
    // AgentSideConnection builds the agent synchronously, mirroring acp/server.ts.
    new AgentSideConnection((conn: AgentSideConnection) => {
      agent = new AcpGatewayAgent(conn, this.deps.gateway, this.deps.opts);
      agent.start();
      return agent;
    }, relay.stream);
    logDebug(`${LOG_PREFIX} opened channel ${channelId}`);
    return { relay, agent };
  }

  private close(channelId: string): void {
    const channel = this.channels.get(channelId);
    if (!channel) {
      return;
    }
    this.channels.delete(channelId);
    // Rejects in-flight prompts and clears their active runs before the stream ends.
    channel.agent.handleGatewayDisconnect(CHANNEL_CLOSED_REASON);
    channel.relay.close();
    logDebug(`${LOG_PREFIX} closed channel ${channelId}`);
  }
}
