import type { CSSProperties } from 'react';
/**
 * An agent's colour in the DOM and on a 2D canvas: THE colour rule's answer (`agentColourSlot`) as a token reference, never a
 * literal. An agent of an area wears the area's own token; the others have a slot of the palette, `var(--aw-agent-N)`, which the
 * shell maps onto the world palette token the figures use, so a theme sets every agent colour.
 */
import { AGENT_COLOUR_SLOTS, agentColourIndex, agentColourSlot, type AgentIdentity } from '@builderforce/agent-world/stage';
export { agentColourIndex };

export const AGENT_COLOURS = [
    'var(--aw-agent-0)', 'var(--aw-agent-1)', 'var(--aw-agent-2)', 'var(--aw-agent-3)',
    'var(--aw-agent-4)', 'var(--aw-agent-5)', 'var(--aw-agent-6)',
] as const;

/** The shell's own name for a slot's colour: the palette's `--aw-agent-N`, an area's token itself. */
const slotName = (slot: number): string => (slot < AGENT_COLOURS.length ? '--aw-agent-' + slot : AGENT_COLOUR_SLOTS[slot]!.token);

/** An agent's colour as the DOM's `--c`: plates, ask cards, needs-you dots, chat swatches. */
export function agentSwatch(agent: string | AgentIdentity): CSSProperties {
    return { '--c': `var(${slotName(agentColourSlot(agent))})` } as CSSProperties;
}

/**
 * The agent's colour: the theme's token resolved from `style` (a computed style: what a canvas must paint with), else the token's
 * reference (a CSS value: what the DOM paints with).
 */
export function laneColour(agent: string | AgentIdentity, style?: Pick<CSSStyleDeclaration, 'getPropertyValue'>): string {
    const name = slotName(agentColourSlot(agent));
    return style?.getPropertyValue(name).trim() || `var(${name})`;
}
