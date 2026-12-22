/**
 * The landmarks' palette: each of the design's fixed place materials (M:2690-2712, M:2466-2487, M:1582-1608) named for
 * what it paints and resolved from a token, never a literal. The greys are the places' OWN materials (`--stage-place-*`,
 * the mockup's fixed greys, the same in both themes); the hues come from the ordered agent and site sets (indexed with
 * `agentColour` / `siteColour`, as the tokens ask). Only a pad that IS ground (the ops yard's, the design's `plaza` role)
 * and the gate's road take a ground role. This is the ONE role → token map every place builder and the kiosks read.
 */

import type { ThemeColors, WorldColors } from '../../../scene/themeColors';
import { agentColour, siteColour } from '../../../scene/themeTokens';

export interface LandmarkTones {
    /** Posts, roofs, the launch pad, an apron (the design's slate grey, #59636f). */
    trim: string;
    /** A plinth a creation stands on, the Knowledge base (the design's #666666). */
    plinth: string;
    /** The depot's roof (the design's dark slate). */
    slate: string;
    /** Doors, frames, rotors (the design's near-black slate). */
    dark: string;
    /** Server cabinets (the ops yard's, the environments' racks). */
    cabinet: string;
    /** A pad lying on the ground: the design's `plaza` role, so it follows the plaza in both themes. */
    pad: string;
    /** The server depot's walls. */
    body: string;
    /** The rocket's body, the test lab, sheets and faces. */
    white: string;
    /** The tank's lid and the mast's dish. */
    pale: string;
    /** Steel: the gantry, the mast's pole, rails and legs. */
    steel: string;
    /** The data tank's metal body (the design's #7f8fa6, a bluer steel). */
    tank: string;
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
        trim: world.placeTrim,
        plinth: world.placePlinth,
        slate: world.placeSlate,
        dark: world.placeDark,
        cabinet: world.placeCabinet,
        pad: colors.plaza,
        body: world.placeBody,
        white: world.placeWhite,
        pale: world.placePale,
        steel: world.placeSteel,
        tank: world.placeTank,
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

/** A kiosk's body and post (the design's `kiosk` role, M:1571-1572): the building envelope on a grey post. */
export interface KioskTones {
    body: string;
    post: string;
}

/** The kiosks' tones; before the world tones are read the post takes the body's colour (never a literal). */
export function kioskTones(colors: Pick<ThemeColors, 'envelope'>, world: Pick<WorldColors, 'placePost'> | null): KioskTones {
    return { body: colors.envelope, post: world?.placePost ?? colors.envelope };
}
