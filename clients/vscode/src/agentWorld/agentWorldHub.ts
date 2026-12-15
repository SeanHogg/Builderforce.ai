import { PROTOCOL_VERSION, type ProtocolBody, type ProtocolEvent } from "@builderforce/agent-world";
import { AGENT_WORLD_LOG_LIMIT, AGENT_WORLD_EVENT_FRAME, type AgentWorldEventFrame, type AgentWorldWireEvent } from "../panels/agentWorldFrames";
import { messageOf } from "../shared/messageOf";

/**
 * The host's ONE hub of agent activity (Agent World Protocol v1). Every source (`agentWorldSources.ts`) maps its activity onto
 * protocol events and `emit`s them here. The hub numbers them into one stream, keeps the last {@link AGENT_WORLD_LOG_LIMIT} in
 * a ring (what a panel opened later replays) and broadcasts each as an `agentWorld.event` frame to every attached webview.
 * Paths and ranges only: a source never puts file contents or a secret on an event.
 */

export { AGENT_WORLD_LOG_LIMIT };
/** The stream every hub event is numbered in. */
export const AGENT_WORLD_STREAM = "host";

/** How the host names an agent on the protocol. A chat's run key is positive (the saved chat's id); a sub-agent's is its own (not a chat). */
export const runAgentId = (runKey: number): string => (runKey > 0 ? `chat:${runKey}` : `child:${runKey}`);
/** The native `@builderforce` chat participant's own turn. */
export const NATIVE_AGENT_ID = "native";
/** A sub-agent known only by name (the native view's approval modal names it). */
export const namedAgentId = (name: string): string => `agent:${name}`;

/** Anything that can be posted a frame: a webview panel. */
export interface AgentWorldSink {
  post(frame: AgentWorldEventFrame): void;
}

export interface AgentWorldHubOptions {
  now?: () => number;
  limit?: number;
  /** Where a sink that threw is reported (never swallowed). */
  log: (message: string) => void;
}

export interface AgentWorldHub {
  /** Number, keep and broadcast these events. */
  emit(bodies: readonly ProtocolBody[]): void;
  /** The kept events, oldest first: a copy built at call time, so a caller cannot change the log. */
  history(): readonly ProtocolEvent[];
  /** Feed the sink every new event (no replay). Returns the detach. */
  attach(sink: AgentWorldSink): () => void;
  /** Send the sink the whole log, oldest first, preceded by the pinned snapshot the ring may have trimmed. The reducer drops what the sink already has (order is `(stream, seq)`). */
  replay(sink: AgentWorldSink): void;
  /** Agents whose tool activity a richer source reports (a local ACP agent's line ranges), so the run-host source leaves their `run.tool` echoes alone: one report per tool call. */
  readonly claims: Set<string>;
  dispose(): void;
}

export function createAgentWorldHub(options: AgentWorldHubOptions): AgentWorldHub {
  const now = options.now ?? Date.now;
  const limit = options.limit ?? AGENT_WORLD_LOG_LIMIT;
  let seq = 0;
  // A fixed-size ring: `head` is the oldest slot, `size` the kept count, so a full log overwrites in O(1) instead of copying.
  const capacity = Math.max(1, limit);
  const ring: (ProtocolEvent | undefined)[] = new Array(capacity);
  let head = 0;
  let size = 0;
  const kept = (): ProtocolEvent[] => Array.from({ length: size }, (_, i) => ring[(head + i) % capacity] as ProtocolEvent);
  const sinks = new Set<AgentWorldSink>();
  const claims = new Set<string>();

  const deliver = (sink: AgentWorldSink, event: ProtocolEvent, replayed = false): void => {
    try {
      sink.post({ type: AGENT_WORLD_EVENT_FRAME, event: event as AgentWorldWireEvent, ...(replayed ? { replayed: true as const } : {}) });
    } catch (error) {
      options.log(`[agent world] a panel could not take an event: ${messageOf(error)}`);
    }
  };

  /**
   * What the ring must never forget while it is still true: a live agent's latest `agent.joined` and `agent.status`, and every
   * open `agent.waiting`. A replay sends these ahead of the ring (original seq), so 1000 tool events cannot drop an agent.
   */
  const pinned = new Map<string, ProtocolEvent>();
  const pin = (event: ProtocolEvent): void => {
    switch (event.type) {
      case "agent.joined": pinned.set(`joined:${event.agentId}`, event); break;
      case "agent.status":
        // A settled status is a run's end (done, failed or cancelled). A chat never emits `agent.left`, so without this its pin lasts forever.
        if (event.settled) {
          pinned.delete(`joined:${event.agentId}`);
          pinned.delete(`status:${event.agentId}`);
        } else pinned.set(`status:${event.agentId}`, event);
        break;
      case "agent.waiting": pinned.set(`ask:${event.askId}`, event); break;
      case "agent.answered":
      case "agent.approved": pinned.delete(`ask:${event.askId}`); break;
      case "agent.left":
        pinned.delete(`joined:${event.agentId}`);
        pinned.delete(`status:${event.agentId}`);
        break;
      default: break;
    }
  };

  return {
    emit(bodies) {
      for (const body of bodies) {
        const event = { ...body, v: PROTOCOL_VERSION, seq: ++seq, ts: now(), stream: AGENT_WORLD_STREAM } as ProtocolEvent;
        pin(event);
        if (size < capacity) {
          ring[(head + size) % capacity] = event;
          size += 1;
        } else {
          ring[head] = event;
          head = (head + 1) % capacity;
        }
        for (const sink of [...sinks]) deliver(sink, event);
      }
    },
    history: () => kept(),
    attach(sink) {
      sinks.add(sink);
      return () => sinks.delete(sink);
    },
    replay(sink) {
      const log = kept();
      const seqs = new Set(log.map((event) => event.seq));
      const snapshot = [...pinned.values()].filter((event) => !seqs.has(event.seq));
      for (const event of [...snapshot, ...log].sort((a, b) => a.seq - b.seq)) deliver(sink, event, true);
    },
    claims,
    dispose() {
      sinks.clear();
      claims.clear();
      ring.fill(undefined);
      head = 0;
      size = 0;
      pinned.clear();
    },
  };
}

/**
 * One panel's link to the hub. The hub is read LAZILY (when the webview asks), so the link does not depend on whether the panel
 * or the hub was created first. `replay` sends the log and THEN attaches the live sink (the host is single-threaded, so the two
 * reach the webview with no gap and no reordering: a live event can never arrive ahead of the replayed `agent.joined` it follows).
 * Asking again does not attach a second sink.
 */
export function createAgentWorldLink(options: { hub: () => AgentWorldHub | undefined; post: AgentWorldSink["post"]; log: (message: string) => void }): { replay(): void; dispose(): void } {
  const sink: AgentWorldSink = { post: options.post };
  let detach: (() => void) | undefined;
  return {
    replay() {
      const hub = options.hub();
      if (!hub) return options.log("[agent world] a panel asked for the activity log but the hub is not installed yet");
      hub.replay(sink);
      detach ??= hub.attach(sink);
    },
    dispose() {
      detach?.();
      detach = undefined;
    },
  };
}
