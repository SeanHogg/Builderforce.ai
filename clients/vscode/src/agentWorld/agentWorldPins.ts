import type { ProtocolBody, ProtocolEvent } from "@builderforce/agent-world";

/**
 * What the hub's ring must never forget while it is still true: a live agent's latest `agent.joined` and `agent.status`, and every
 * open `agent.waiting`. A replay sends these ahead of the ring, so 1000 tool events cannot drop an agent. One fact replaces the
 * last of its kind, and an agent's go when it leaves or its run ends. Not every source says that, so two more rules bound them:
 * an agent known only because it asked goes once it is answered, and past {@link PINNED_AGENTS_MAX} the one heard from least
 * recently goes. An agent that waits on a person always stays.
 *
 * One that went for lack of room is set aside, not replayed, and is pinned again with all its facts when it is next heard from. As
 * many are set aside as are pinned. An agent silent for longer than that has to join again before a late panel shows it: to keep
 * every join would be to have no bound, as some sources never say that an agent left.
 */
export const PINNED_AGENTS_MAX = 200;

type EventOf<T extends ProtocolEvent["type"]> = Extract<ProtocolEvent, { type: T }>;
type Joined = EventOf<"agent.joined">;

type Status = EventOf<"agent.status">;

interface PinnedAgent {
  joined?: Joined;
  /** The last status, after those that said something the later ones leave open. */
  statuses?: readonly Status[];
  /** It joined only to ask: nothing else says it is at work. */
  onlyAsks: boolean;
}

/** What a status may leave open, which means that it stays as it was (a model call's tokens say nothing of the state). */
const LASTING = ["state", "task", "paused"] as const;
/** At most one status for each of {@link LASTING}, and the last. A new run is never held, so it tells of `paused` too. */
const stillTold = (statuses: readonly Status[]): Status[] =>
  statuses.filter((status, at) => at === statuses.length - 1 || LASTING.some((field) => status[field] !== undefined
    && statuses.slice(at + 1).every((later) => later[field] === undefined && !(field === "paused" && later.newRun))));

export interface AgentWorldPins {
  /** Take in an event; `batch` is what was reported together with it. The agents it dropped that did not say they left. */
  keep(event: ProtocolEvent, batch: readonly ProtocolBody[]): readonly string[];
  /** What was known of an agent that is set aside. */
  setAside(agentId: string): readonly ProtocolEvent[];
  /** The agent's last join, while it is pinned or set aside. */
  joined(agentId: string): Joined | undefined;
  events(): ProtocolEvent[];
  clear(): void;
}

export function createAgentWorldPins(max = PINNED_AGENTS_MAX): AgentWorldPins {
  /** Least recently heard from first. */
  const agents = new Map<string, PinnedAgent>();
  /** Out of room, longest ago first. */
  const setAside = new Map<string, PinnedAgent>();
  const asks = new Map<string, EventOf<"agent.waiting">>();
  const isAsking = (agentId: string): boolean => [...asks.values()].some((ask) => ask.agentId === agentId);
  const known = (agentId: string): PinnedAgent | undefined => agents.get(agentId) ?? setAside.get(agentId);

  const forget = (agentId: string): void => {
    agents.delete(agentId);
    setAside.delete(agentId);
  };

  /** The agents dropped by the event that is being taken in. */
  let dropped: string[] = [];
  const factsOf = ({ joined, statuses = [] }: PinnedAgent): ProtocolEvent[] => [...(joined ? [joined] : []), ...statuses];

  const put = (agentId: string, agent: PinnedAgent): void => {
    forget(agentId);
    agents.set(agentId, agent);
    if (agents.size <= max) return;
    const asking = new Set([...asks.values()].map((ask) => ask.agentId));
    for (const [id, silent] of agents) {
      if (id === agentId || asking.has(id)) continue;
      agents.delete(id);
      dropped.push(id);
      setAside.set(id, silent);
      break;
    }
    for (const id of setAside.keys()) {
      if (setAside.size <= max) break;
      setAside.delete(id);
    }
  };

  /** A known agent was heard from. */
  const heard = (agentId: string, more: Partial<PinnedAgent> = {}): void => {
    const agent = known(agentId);
    if (agent) put(agentId, { ...agent, ...more });
  };

  const answered = (askId: string): void => {
    const agentId = asks.get(askId)?.agentId;
    asks.delete(askId);
    if (agentId === undefined || !agents.get(agentId)?.onlyAsks || isAsking(agentId)) return;
    agents.delete(agentId);
    dropped.push(agentId);
  };

  return {
    keep(event, batch) {
      dropped = [];
      switch (event.type) {
        case "agent.joined": {
          const last = known(event.agentId);
          const asksNow = batch.some((body) => body.type === "agent.waiting" && body.agentId === event.agentId);
          put(event.agentId, { ...last, joined: event, onlyAsks: asksNow && (last?.onlyAsks ?? true) });
          break;
        }
        case "agent.status":
          // A settled status is a run's end (done, failed or cancelled). A chat never emits `agent.left`.
          if (event.settled) forget(event.agentId);
          else {
            const last = known(event.agentId);
            put(event.agentId, { ...last, statuses: stillTold([...(last?.statuses ?? []), event]), onlyAsks: false });
          }
          break;
        // A call is work, whatever the agent was first seen for.
        case "agent.tool": heard(event.agentId, { onlyAsks: false }); break;
        case "agent.waiting":
          asks.set(event.askId, event);
          heard(event.agentId);
          break;
        case "agent.answered":
        case "agent.approved": answered(event.askId); break;
        case "agent.left": forget(event.agentId); break;
        default: if ("agentId" in event) heard(event.agentId);
      }
      return dropped;
    },
    setAside: (agentId) => { const agent = setAside.get(agentId); return agent ? factsOf(agent) : []; },
    joined: (agentId) => known(agentId)?.joined,
    events: () => [...[...agents.values()].flatMap(factsOf), ...asks.values()],
    clear() {
      agents.clear();
      setAside.clear();
      asks.clear();
    },
  };
}
