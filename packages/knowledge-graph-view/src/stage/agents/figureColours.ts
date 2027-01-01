/**
 * The colours of an agent's figure, from the world tones (`WORLD_TOKENS`). Which one is THE colour rule's answer
 * (`agentColourSlot`: its area's, else one of its own), as it is for its lane, its plate and its mark in a chat, so they
 * are one colour. The parts take shades of it (M:1727): a lighter head, dark eyes, the limbs a touch darker.
 */
import { Color } from 'three';
import { agentColourSlot, type AgentIdentity } from '@builderforce/agent-world/stage';
import { AVATAR_BODY } from '@builderforce/stage3d/stage';
import { AGENT_SLOT_TONES, type AgentSlotTone, type WorldColors } from '../../scene/themeTokens';

/** The agent's tone in the World palette. */
export function figureTone(agent: string | AgentIdentity): AgentSlotTone {
    return AGENT_SLOT_TONES[agentColourSlot(agent)]!;
}

/** The colour of a slot (`agentColourSlot`), resolved from a world reading: what a spark or an envelope carries. */
export const slotColour = (slot: number, world: Pick<WorldColors, AgentSlotTone>): string => world[AGENT_SLOT_TONES[slot]!];

/** The agent's resolved colour from a world reading. */
export const figureColour = (agent: string | AgentIdentity, world: Pick<WorldColors, AgentSlotTone>): string => world[figureTone(agent)];

/** How much lighter the head is (M:1727 `offsetHSL(0, 0, .12)`), and how much lighter a sub-agent is than its tone. */
export const HEAD_LIFT = 0.12;
export const SUB_AGENT_LIFT = 0.1;

const TORSO_LIGHT = AVATAR_BODY.find((part) => part.joint === 'root')!.light;

/**
 * One colour per part of `AVATAR_BODY`, in its order: the head lifted, the eyes and limbs shaded by the part's light
 * relative to the torso. `fade` (0 … 1) mixes toward `bg` (a dimmed chat, a hidden agent fading out).
 */
export function figurePartColours(base: string, options: { sub?: boolean; fade?: number; bg?: string } = {}): Color[] {
    const tone = new Color(base);
    if (options.sub) tone.offsetHSL(0, 0, SUB_AGENT_LIFT);
    const bg = options.bg ? new Color(options.bg) : null;
    return AVATAR_BODY.map(({ part, light }) => {
        const colour = part === 'head' ? tone.clone().offsetHSL(0, 0, HEAD_LIFT) : tone.clone().multiplyScalar(Math.min(1, light / TORSO_LIGHT));
        return bg && options.fade ? colour.lerp(bg, options.fade) : colour;
    });
}
