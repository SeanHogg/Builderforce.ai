import { createContext } from 'react';
import type { AskCard, AskDecision, LayerAgent, WorldActivityState } from '@builderforce/agent-world/stage';
import type { AgentWorldCopy, AgentWorldRow } from './agentWorldTypes';

export interface WorldActivity {
    agents: readonly LayerAgent[];
    cards: readonly AskCard[];
    copy: AgentWorldCopy;
    focusedChat: string | undefined;
    hiddenChats: ReadonlySet<string>;
    focusAsk(id: string): void;
    selectAgent(id: string): void;
    onAnswer: ((decision: AskDecision) => Promise<void>) | undefined;
    /** Pause / Resume of an agent's run (`agentPausePort`); absent when the host cannot pause one. */
    pause?: AgentPausePort;
}

/** An agent's Pause chip as the world calls it: held or not, whether its run can be paused now, and the ONE toggle. */
export interface AgentPausePort {
    paused(agentId: string): boolean;
    can(agentId: string): boolean;
    toggle(agentId: string): void;
}

/**
 * The world's pause port over a host's `onPause` (the run store's `setRunPaused`, through the host's run key for the agent): an agent
 * can be paused while it works (not idle, not ended) and resumed while held; a person is never paused, nor an agent the host has no
 * run behind (`canPause` false: a launcher-workforce agent), so no chip does nothing.
 */
export function agentPausePort(agents: readonly LayerAgent[], onPause: (agentId: string, paused: boolean) => void, canPause?: (agentId: string) => boolean): AgentPausePort {
    const byId = new Map(agents.map(agent => [agent.id, agent]));
    const paused = (id: string) => byId.get(id)?.paused === true;
    return {
        paused,
        can: (id) => {
            const agent = byId.get(id) as (LayerAgent & { person?: boolean }) | undefined;
            if (!agent || agent.person || canPause?.(id) === false) return false;
            return paused(id) || (agent.state !== undefined && agent.state !== 'idle' && agent.state !== 'failed');
        },
        toggle: (id) => onPause(id, !paused(id)),
    };
}

export const WorldActivityContext = createContext<WorldActivity | null>(null);

/** A person in the room as a figure on the stage: a dotted plate, "you" for the viewer, and what they last sent. */
export function personAgent(row: AgentWorldRow): LayerAgent & { person: true; you?: true; said?: string } {
    return { id: row.id, name: row.title, role: row.title, person: true, ...(row.you ? { you: true as const } : {}), ...(row.said ? { said: row.said } : {}), ...(row.at ? { focus: row.at } : {}) };
}

export function activityAgents(world: WorldActivityState): LayerAgent[] {
    const byId = new Map(world.agents.map(agent => [agent.id, agent]));
    const waiting = new Set(world.asks.map(ask => ask.agentId));
    return world.agents.map(agent => {
        let owner: typeof agent | undefined = agent;
        const seen = new Set<string>();
        while (owner?.parentId && !seen.has(owner.id)) {
            seen.add(owner.id);
            owner = byId.get(owner.parentId) ?? owner;
        }
        const chatId = owner?.source === 'chat' || owner?.id.startsWith('chat:') ? owner.id : undefined;
        return { ...agent, ...(chatId ? { chatId } : {}), waiting: waiting.has(agent.id) };
    });
}

/**
 * The chats to list, with their titles: the host's rows, each under the id its agents carry (the row's own, or `chat:` before it), then
 * the agents' chats that no row names, by the agent that leads them.
 */
export function chatTitles(agentById: ReadonlyMap<string, LayerAgent>, rows: readonly Pick<AgentWorldRow, 'id' | 'title'>[]): ReadonlyMap<string, string> {
    const order = new Map<string, number>();
    for (const { chatId } of agentById.values()) if (chatId && !order.has(chatId)) order.set(chatId, order.size);
    const at = (chatId: string) => order.get(chatId) ?? Infinity;
    const titles = new Map<string, string>();
    for (const { id, title } of rows) {
        const prefixed = `chat:${id}`;
        titles.set(at(prefixed) < at(id) ? prefixed : id, title);
    }
    for (const chatId of order.keys()) {
        if (titles.has(chatId)) continue;
        const lead = agentById.get(chatId);
        titles.set(chatId, lead?.name ?? lead?.role ?? chatId);
    }
    return titles;
}
