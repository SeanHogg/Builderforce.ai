/** One colour per agent (mockup PALETTE): a lane keeps its agent's colour wherever it is drawn. Themes set `--aw-agent-N`; these are the fallbacks. */
export const AGENT_COLOURS = ['#4c8dff', '#22b8c7', '#e0a429', '#a371f7', '#2fb36b', '#46c486', '#7bd389'] as const;

/** A stable slot for an agent id (a string hash), so the same agent is the same colour on every render and in every host. */
export function agentColourIndex(agentId: string): number {
    let hash = 0;
    for (let i = 0; i < agentId.length; i++) hash = (hash * 31 + agentId.charCodeAt(i)) | 0;
    return Math.abs(hash) % AGENT_COLOURS.length;
}

/** The agent's colour: the theme's `--aw-agent-N` where it sets one, else the palette. */
export function laneColour(agentId: string, style?: Pick<CSSStyleDeclaration, 'getPropertyValue'>): string {
    const index = agentColourIndex(agentId);
    return style?.getPropertyValue('--aw-agent-' + index).trim() || AGENT_COLOURS[index]!;
}
