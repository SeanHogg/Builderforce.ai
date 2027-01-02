/**
 * The agents that lead the areas, each in the World once. This is the ONE place that says so, over everybody who joined, in whatever
 * order they did: a lead nobody here works as stands at its town (`source: 'roster'`), and everybody here by one of its ids is one
 * agent. Whose ids are whose the host says (`AreaLead.is`). Pure.
 */
import { liveStateOf, type WorldActivityState, type WorldAgent } from "./activityModel.js";
import { agentColourSlot, type AgentArea } from "./agentIdentity.js";

export interface AreaLead {
  id: string;
  name: string;
  area: AgentArea;
  /** What it does here, in the host's words, for where it is listed under its name. */
  duty?: string;
  /** Whether an id names it: its own, its seat's, or one it had before. */
  is(ref: string): boolean;
}

const standIn = ({ id, name, area }: AreaLead): WorldAgent => ({
  id, role: name, name, area, source: "roster", lead: false, executive: false, state: "idle",
  colorIndex: agentColourSlot({ id, area }), runs: 0, tokens: 0, spentMc: 0, actions: 0,
});

/**
 * The world with each of these leads in it once. Figures under more than one of its ids become the one that is at work (else the first),
 * which takes over the others' asks and sub-agents. Where a chat or a run works as the lead (`agentRef`), that is the lead, and its
 * own figure is left out while it rests. Two chats that work as the same lead are two pieces of work, and both stay. Nothing to
 * change: the same world (no re-render).
 */
export function withLeads<T extends WorldActivityState>(world: T, leads: readonly AreaLead[]): T {
  const asking = new Set(world.asks.map(({ agentId }) => agentId));
  const busy = (agent: WorldAgent) => liveStateOf(agent) !== "idle" || asking.has(agent.id);
  const joined: WorldAgent[] = [], gone = new Set<string>(), became = new Map<string, string>();
  for (const lead of leads) {
    const own = world.agents.filter(({ id }) => lead.is(id));
    const worked = world.agents.some(({ id, agentRef }) => agentRef !== undefined && lead.is(agentRef) && !lead.is(id));
    const kept = own.find(busy) ?? own[0];
    if (!kept) { if (!worked) joined.push(standIn(lead)); continue; }
    if (worked && !busy(kept)) gone.add(kept.id);
    for (const { id } of own) if (id !== kept.id) { gone.add(id); became.set(id, kept.id); }
  }
  if (!joined.length && !gone.size) return world;
  const now = (id: string) => became.get(id) ?? id;
  return {
    ...world,
    agents: [
      ...world.agents.filter(({ id }) => !gone.has(id)).map((agent) => (agent.parentId && became.has(agent.parentId) ? { ...agent, parentId: now(agent.parentId) } : agent)),
      ...joined,
    ],
    ...(became.size > 0 && { asks: world.asks.map((ask) => (became.has(ask.agentId) ? { ...ask, agentId: now(ask.agentId) } : ask)) }),
  };
}
