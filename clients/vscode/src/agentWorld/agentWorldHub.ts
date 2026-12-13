import { PROTOCOL_VERSION, type ProtocolBody, type ProtocolEvent } from "@builderforce/agent-world";
import { AGENT_WORLD_EVENT_FRAME, type AgentWorldEventFrame, type AgentWorldWireEvent } from "../panels/bridgeProtocol";
import { messageOf } from "../shared/messageOf";

/**
 * The host's ONE hub of agent activity (Agent World Protocol v1). Every source of activity (a chat run, a local ACP agent,
 * a sub-agent, an approval, a workforce) is mapped onto protocol events by its own small adapter and `emit`ted here. The hub
 * numbers them into one stream, keeps the last {@link AGENT_WORLD_LOG_LIMIT} in a ring (what a panel opened later replays,
 * the "Live" timeline), and broadcasts each as an `agentWorld.event` frame to every attached webview.
 *
 * Paths and ranges only: an adapter never puts file contents or a secret on an event.
 */

/** How many events the hub keeps for a panel that opens later. */
export const AGENT_WORLD_LOG_LIMIT = 1000;

/** The stream every hub event is numbered in. */
export const AGENT_WORLD_STREAM = "host";

/** Anything that can be posted a frame: a webview panel. */
export interface AgentWorldSink {
  post(frame: AgentWorldEventFrame): void;
}

export interface AgentWorldHubOptions {
  now?: () => number;
  limit?: number;
  /** Where a sink or listener that threw is reported (never swallowed). */
  log: (message: string) => void;
}

export interface AgentWorldHub {
  /** Number, keep and broadcast these events. */
  emit(bodies: readonly ProtocolBody[]): void;
  /** The kept events, oldest first. */
  history(): readonly ProtocolEvent[];
  /** Feed the sink every new event. A panel asks for the log itself (`agentWorld.replay`, answered by `replay`), so frames posted before its webview was ready are not lost. Returns the detach. */
  attach(sink: AgentWorldSink): () => void;
  /** Send the sink the whole log, oldest first. The reducer drops what the sink already has (order is `(stream, seq)`). */
  replay(sink: AgentWorldSink): void;
  /** In-process listener (no replay). Returns the unsubscribe. */
  subscribe(listener: (event: ProtocolEvent) => void): () => void;
  /**
   * Agents whose tool activity a richer source reports (a local ACP agent's own session updates carry line ranges), so the
   * run-host adapter leaves their `run.tool` echoes alone: one report per tool call, never two.
   */
  readonly claims: Set<string>;
  dispose(): void;
}

export function createAgentWorldHub(options: AgentWorldHubOptions): AgentWorldHub {
  const now = options.now ?? Date.now;
  const limit = options.limit ?? AGENT_WORLD_LOG_LIMIT;
  let seq = 0;
  let log: ProtocolEvent[] = [];
  const sinks = new Set<AgentWorldSink>();
  const listeners = new Set<(event: ProtocolEvent) => void>();
  const claims = new Set<string>();

  const deliver = (sink: AgentWorldSink, event: ProtocolEvent, replayed = false): void => {
    try {
      sink.post({ type: AGENT_WORLD_EVENT_FRAME, event: event as AgentWorldWireEvent, ...(replayed ? { replayed: true as const } : {}) });
    } catch (error) {
      options.log(`[agent world] a panel could not take an event: ${messageOf(error)}`);
    }
  };

  return {
    emit(bodies) {
      for (const body of bodies) {
        const event = { ...body, v: PROTOCOL_VERSION, seq: ++seq, ts: now(), stream: AGENT_WORLD_STREAM } as ProtocolEvent;
        log.push(event);
        if (log.length > limit) log = log.slice(log.length - limit);
        for (const sink of [...sinks]) deliver(sink, event);
        for (const listener of [...listeners]) {
          try {
            listener(event);
          } catch (error) {
            options.log(`[agent world] a listener threw: ${messageOf(error)}`);
          }
        }
      }
    },
    history: () => log,
    attach(sink) {
      sinks.add(sink);
      return () => sinks.delete(sink);
    },
    replay(sink) {
      for (const event of log) deliver(sink, event, true);
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    claims,
    dispose() {
      sinks.clear();
      listeners.clear();
      claims.clear();
      log = [];
    },
  };
}
