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
    registerStage(): () => void;
}

export const WorldActivityContext = createContext<WorldActivity | null>(null);

/** A person in the room as a figure on the stage: a dotted plate, "you" for the viewer, and what they last sent. */
export function personAgent(row: AgentWorldRow): LayerAgent & { person: true; you?: true; said?: string } {
    return { id: row.id, name: row.title, role: row.title, person: true, ...(row.you ? { you: true as const } : {}), ...(row.said ? { said: row.said } : {}) };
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
