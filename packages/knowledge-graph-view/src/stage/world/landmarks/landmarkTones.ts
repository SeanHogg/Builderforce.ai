/**
 * The landmarks' palette: each of the design's fixed place materials (M:2704-2712, M:2478-2487, M:1593-1608) named for
 * what it paints and resolved from a token, never a literal. The hues come from the ordered agent and site sets (indexed
 * with `agentColour` / `siteColour`, as the tokens ask), the greys and darks from the stage's own tones.
 */

import type { ThemeColors, WorldColors } from '../../../scene/themeColors';
import { agentColour, siteColour } from '../../../scene/themeTokens';

export interface LandmarkTones {
    /** Posts, roofs, plinths, the launch pad (the design's slate grey). */
    trim: string;
    /** Doors, cabinets, a depot's roof (the design's near-black slate). */
    dark: string;
    /** The ops yard's pad and the depot's loading door. */
    pad: string;
    /** The server depot's walls. */
    body: string;
    /** The rocket's body and the test lab. */
    white: string;
    /** The tank's lid and the mast's dish. */
    pale: string;
    /** Steel: the gantry, the mast's pole, the tank. */
    steel: string;
    /** The site office's lit window. */
    glass: string;
    /** The gate's road. */
    road: string;
    /** The ops yard's dashed outline (`--stage-border`). */
    border: string;
    blue: string;
    teal: string;
    yellow: string;
    violet: string;
    green: string;
    /** The gate's barrier arm. */
    red: string;
    /** The workshop's timber and the scene plinth's sphere. */
    orange: string;
}

export function landmarkTones(colors: ThemeColors, world: WorldColors): LandmarkTones {
    return {
        trim: colors.worldWall,
        dark: colors.district,
        pad: world.groundRing,
        body: world.buildingBody,
        white: world.lightSky,
        pale: colors.plaza,
        steel: colors.nodeTop,
        glass: world.worldFocus,
        road: colors.road,
        border: colors.border,
        blue: agentColour(0, world),
        teal: agentColour(1, world),
        yellow: agentColour(2, world),
        violet: agentColour(3, world),
        green: agentColour(4, world),
        red: colors.errorText,
        orange: siteColour(0, world),
    };
}
