/**
 * The colours of an agent's figure, from the world tones (`WORLD_TOKENS`, `--stage-agent-1..7`). An agent's slot is
 * `agentColourIndex(agentId)`: the SAME rule the timeline lanes use (`timelineLanes.agentToken`), so a figure and its
 * lane are one colour. The parts take shades of it (M:1727): a lighter head, dark eyes, the limbs a touch darker.
 */
import { Color } from 'three';
import { agentColourIndex } from '@builderforce/agent-world/stage';
import { AVATAR_BODY } from '@builderforce/stage3d/stage';
import { agentTone, type AgentTone, type WorldColors } from '../../scene/themeTokens';

/** The agent's palette tone. */
export function figureTone(agentId: string): AgentTone {
    return agentTone(agentColourIndex(agentId));
}

/** The agent's resolved colour from a world reading. */
export function figureColour(agentId: string, world: Pick<WorldColors, AgentTone>): string {
    return world[figureTone(agentId)];
}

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
