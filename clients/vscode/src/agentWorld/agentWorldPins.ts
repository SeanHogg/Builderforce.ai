import type { ProtocolBody, ProtocolEvent } from "@builderforce/agent-world";

/**
 * What the hub's ring must never forget while it is still true: a live agent's latest `agent.joined` and `agent.status`, and every
 * open `agent.waiting`. A replay sends these ahead of the ring, so 1000 tool events cannot drop an agent. One fact replaces the
 * last of its kind, and an agent's go when it leaves or its run ends. Not every source says that, so two more rules bound them:
 * an agent known only because it asked goes once it is answered, and past {@link PINNED_AGENTS_MAX} the one heard from least
 * recently goes. An agent that waits on a person always stays.
 */
export const PINNED_AGENTS_MAX = 200;

type EventOf<T extends ProtocolEvent["type"]> = Extract<ProtocolEvent, { type: T }>;
type Joined = EventOf<"agent.joined">;

interface PinnedAgent {
  joined?: Joined;
  status?: EventOf<"agent.status">;
  /** It joined only to ask: nothing else says it is at work. */
  onlyAsks: boolean;
}

export interface AgentWorldPins {
  /** Take in an event; `batch` is what was reported together with it. */
  keep(event: ProtocolEvent, batch: readonly ProtocolBody[]): void;
  /** The agent's last join, while it is pinned. */
  joined(agentId: string): Joined | undefined;
  events(): ProtocolEvent[];
  clear(): void;
}

export function createAgentWorldPins(max = PINNED_AGENTS_MAX): AgentWorldPins {
  /** Least recently heard from first. */
  const agents = new Map<string, PinnedAgent>();
  const asks = new Map<string, EventOf<"agent.waiting">>();
  const isAsking = (agentId: string): boolean => [...asks.values()].some((ask) => ask.agentId === agentId);

  const put = (agentId: string, agent: PinnedAgent): void => {
    agents.delete(agentId);
    agents.set(agentId, agent);
    if (agents.size <= max) return;
    const asking = new Set([...asks.values()].map((ask) => ask.agentId));
    for (const id of agents.keys()) {
      if (id === agentId || asking.has(id)) continue;
      agents.delete(id);
      return;
    }
  };

  const answered = (askId: string): void => {
    const agentId = asks.get(askId)?.agentId;
    asks.delete(askId);
    if (agentId !== undefined && agents.get(agentId)?.onlyAsks && !isAsking(agentId)) agents.delete(agentId);
  };

  return {
    keep(event, batch) {
      switch (event.type) {
        case "agent.joined": {
          const last = agents.get(event.agentId);
          const asksNow = batch.some((body) => body.type === "agent.waiting" && body.agentId === event.agentId);
          put(event.agentId, { ...last, joined: event, onlyAsks: asksNow && (last?.onlyAsks ?? true) });
          break;
        }
        case "agent.status":
          // A settled status is a run's end (done, failed or cancelled). A chat never emits `agent.left`.
          if (event.settled) agents.delete(event.agentId);
          else put(event.agentId, { ...agents.get(event.agentId), status: event, onlyAsks: false });
          break;
        case "agent.waiting": asks.set(event.askId, event); break;
        case "agent.answered":
        case "agent.approved": answered(event.askId); break;
        case "agent.left": agents.delete(event.agentId); break;
        default: {
          const agent = "agentId" in event ? agents.get(event.agentId) : undefined;
          if (agent && "agentId" in event) put(event.agentId, agent);
        }
      }
    },
    joined: (agentId) => agents.get(agentId)?.joined,
    events: () => [...[...agents.values()].flatMap(({ joined, status }) => [joined, status].filter((event) => event !== undefined)), ...asks.values()],
    clear() {
      agents.clear();
      asks.clear();
    },
  };
}
