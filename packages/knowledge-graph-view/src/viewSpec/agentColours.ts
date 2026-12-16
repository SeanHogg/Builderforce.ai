import type { CSSProperties } from 'react';
/**
 * One colour per agent slot (mockup PALETTE): a lane keeps its agent's colour wherever it is drawn. Token references only,
 * `var(--aw-agent-N)` — the shell maps each onto the world palette token the figures use (`agentTone`), so a theme sets
 * every agent colour and none is a literal here.
 */
export const AGENT_COLOURS = [
    'var(--aw-agent-0)', 'var(--aw-agent-1)', 'var(--aw-agent-2)', 'var(--aw-agent-3)',
    'var(--aw-agent-4)', 'var(--aw-agent-5)', 'var(--aw-agent-6)',
] as const;

/** A stable slot for an agent id (a string hash): the Agent World's ONE colour rule, shared with the figures. */
import { agentColourIndex } from '@builderforce/agent-world/stage';
export { agentColourIndex };

/**
 * An agent's colour as the DOM's `--c` (plates, ask cards, needs-you dots, chat swatches): its `agentColourIndex` slot,
 * `--aw-agent-N`, which the shell maps onto the same world palette token the figures use (`agentTone`).
 */
export function agentSwatch(agentId: string): CSSProperties {
    return { '--c': AGENT_COLOURS[agentColourIndex(agentId)] } as CSSProperties;
}

/**
 * The agent's colour: the theme's `--aw-agent-N` resolved from `style` (a computed style: what a canvas must paint with),
 * else its token reference (a CSS value: what the DOM paints with).
 */
export function laneColour(agentId: string, style?: Pick<CSSStyleDeclaration, 'getPropertyValue'>): string {
    const index = agentColourIndex(agentId);
    return style?.getPropertyValue('--aw-agent-' + index).trim() || AGENT_COLOURS[index]!;
}
