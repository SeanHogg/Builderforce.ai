/**
 * The leads of the areas: one that works in no session and on nothing stands beside the town it leads, facing it (the design's crew).
 * A town the host does not show has no lead standing at it. Pure.
 */

import { agentAreaOf, liveStateOf, type AgentArea, type LayerAgent, type SlotPosition, type WorldAgent } from '@builderforce/agent-world/stage';
import type { TownStand } from '../world/towns/townStands';

/** How far from the town's edge on the side of the plaza, and up from its south edge; design units. */
const BESIDE = 1.8, UP = 2.5;
/** The slot a lead is sent to. No place has such an id, so it is never mistaken for the place the agent works at. */
const slotId = (area: string): string => `town-lead:${area}`;

/** The spot of each town's lead, world units. */
export const townLeadSlots = (towns: readonly TownStand[], unit: number): SlotPosition[] => towns.map(({ row, x, z, width, depth }) => ({
    id: slotId(row.town.town), x: (x - (x < 0 ? -1 : 1) * (width / 2 + BESIDE)) * unit, y: 0, z: (z + depth / 2 - UP) * unit, look: { x: x * unit, z: z * unit },
}));

/** The area this agent leads, when it is one of the workspace's leads without work (`source: 'roster'`) and nothing else says where it is. */
export function leadsWithoutWork(agent: LayerAgent & Pick<WorldAgent, 'source'>): AgentArea | undefined {
    if (agent.source !== 'roster' || agent.focus || agent.chatId || agent.parentId || agent.waiting || liveStateOf(agent) !== 'idle') return undefined;
    return agentAreaOf(agent);
}

/** The agents as the crowd places them: a lead without work is sent to its town's spot, when there is one. Every other stays as it is. */
export function sendLeadsHome(agents: readonly LayerAgent[], slots: readonly SlotPosition[]): readonly LayerAgent[] {
    if (!slots.length) return agents;
    const known = new Set(slots.map(({ id }) => id));
    return agents.map((agent) => {
        const area = leadsWithoutWork(agent);
        return area && known.has(slotId(area)) ? { ...agent, focus: slotId(area) } : agent;
    });
}
