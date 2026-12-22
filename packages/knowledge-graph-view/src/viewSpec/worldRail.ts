/**
 * The world rail's behaviour over the published rig (mockup NAV, M:3119-3130): − leaves a building's interior, reset also
 * lets go of the pick, Flat / 3D jump to the two ends of the zoom and its label follows how flat the view really is.
 * Pure over the chrome the stage and the knowledge view publish; the rail component itself only draws.
 */
import { worldZoomKnob } from '@builderforce/agent-world/placement';
import type { GraphChrome, NavAction, RigChrome, SceneChrome } from './worldGraph';

/** Below this depth (0 flat … 1 3D) the view reads as the flat map: the mockup's `flatness() > 0.6`. */
export const RAIL_FLAT_DEPTH = 0.4;

/** The 3D end the Flat / 3D button flies to (the mockup's `zoomTo(36)`), as a track level. */
export const THREE_D_LEVEL = worldZoomKnob(36);

export const isRailFlat = (depth: number): boolean => depth < RAIL_FLAT_DEPTH;

/** The Flat / 3D button's state: the real flatness of the published rig, else the knowledge view's switch. */
export function railFlat(rig: RigChrome | null, graph: Pick<GraphChrome, 'flat'> | null): boolean | undefined {
    if (rig) return isRailFlat(rig.depth);
    return graph?.flat;
}

/** The setter the Flat / 3D button drives: the stage's own switch (the lot), else the knowledge view's. */
export function railSetFlat(rig: RigChrome | null, graph: Pick<GraphChrome, 'setFlat'> | null): ((flat: boolean) => void) | undefined {
    const set = rig?.setFlat ?? graph?.setFlat;
    if (!set) return undefined;
    // The two ends of the zoom (mockup: Flat flies out to the flat map, 3D back in), where the world model has a track.
    return (flat) => { set(flat); rig?.track?.(flat ? 0 : THREE_D_LEVEL); };
}

export interface RailContext {
    scene: Pick<SceneChrome, 'climb'> | null;
    /** Lets go of the pick (the stage's selection and the shell's picked place). */
    clearSelection(): void;
}

/** The rig the rail drives: − out of a building climbs to the city, reset climbs out and drops the pick first. */
export function railRig(rig: RigChrome | null, ctx: RailContext): RigChrome | null {
    if (!rig) return null;
    const inside = !!rig.interior && !!ctx.scene;
    const nav = (action: NavAction) => {
        if (action === 'out' && inside) { ctx.scene!.climb(0); return; }
        if (action === 'reset') {
            ctx.clearSelection();
            if (inside) ctx.scene!.climb(0);
        }
        rig.nav(action);
    };
    return { ...rig, nav };
}
