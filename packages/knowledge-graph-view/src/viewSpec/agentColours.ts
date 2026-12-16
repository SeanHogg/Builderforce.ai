import type { CSSProperties } from 'react';
/** One colour per agent (mockup PALETTE): a lane keeps its agent's colour wherever it is drawn. Themes set `--aw-agent-N`; these are the fallbacks. */
export const AGENT_COLOURS = ['#4c8dff', '#22b8c7', '#e0a429', '#a371f7', '#2fb36b', '#46c486', '#7bd389'] as const;

/** A stable slot for an agent id (a string hash): the Agent World's ONE colour rule, shared with the figures. */
import { agentColourIndex } from '@builderforce/agent-world/stage';
export { agentColourIndex };

/**
 * An agent's colour as the DOM's `--c` (plates, ask cards, needs-you dots, chat swatches): its `agentColourIndex` slot,
 * `--aw-agent-N`, which the shell maps onto the same world palette token the figures use (`agentTone`).
 */
export function agentSwatch(agentId: string): CSSProperties {
    return { '--c': `var(--aw-agent-${agentColourIndex(agentId)})` } as CSSProperties;
}

/** The agent's colour: the theme's `--aw-agent-N` where it sets one, else the palette. */
export function laneColour(agentId: string, style?: Pick<CSSStyleDeclaration, 'getPropertyValue'>): string {
    const index = agentColourIndex(agentId);
    return style?.getPropertyValue('--aw-agent-' + index).trim() || AGENT_COLOURS[index]!;
}
