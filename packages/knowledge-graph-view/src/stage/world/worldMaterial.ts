/**
 * The ONE lit material of the world (the design's `mat(color, o)`, M:1510): a `MeshStandardMaterial` at roughness .75 and
 * metalness .04, so every landmark, figure, ground and plaza takes the hemisphere + sun of `WorldLighting`, the sun's
 * shadow and the scene fog the same way. Colours are token colours the caller resolved (`ThemeColors`, the world tokens);
 * no literal colour lives here.
 */

import { useEffect, useMemo } from 'react';
import {
    MeshBasicMaterial, MeshStandardMaterial, type ColorRepresentation, type MeshBasicMaterialParameters, type MeshStandardMaterialParameters,
} from 'three';
import { WORLD_SURFACE } from '@builderforce/stage3d/kit';

/** The design's surface, the stage's ONE source (the room's furniture takes it too). */
export { WORLD_SURFACE };

/** A lit world material; `options` override the defaults (the ground's roughness 1, a translucent wall). */
export function worldMaterial(color?: ColorRepresentation, options: MeshStandardMaterialParameters = {}): MeshStandardMaterial {
    return new MeshStandardMaterial({ ...WORLD_SURFACE, ...(color === undefined ? {} : { color }), ...options });
}

/**
 * One lit material for a React mesh, rebuilt when its colour or options change and disposed with the mesh. `options` is
 * compared by value, so an inline object does not rebuild it every render.
 */
export function useWorldMaterial(color?: ColorRepresentation, options?: MeshStandardMaterialParameters): MeshStandardMaterial {
    const key = options ? JSON.stringify(options) : '';
    // eslint-disable-next-line react-hooks/exhaustive-deps
    const material = useMemo(() => worldMaterial(color, options), [color, key]);
    useEffect(() => () => material.dispose(), [material]);
    return material;
}

/**
 * The one unlit material (the design's `!` colours: a lamp, a lit window, a glowing rim): its colour lands as the token says it, and
 * only the fog dims it. Disposed with its owner.
 */
export function useUnlitMaterial(options?: MeshBasicMaterialParameters): MeshBasicMaterial {
    const key = options ? JSON.stringify(options) : '';
    // eslint-disable-next-line react-hooks/exhaustive-deps
    const material = useMemo(() => new MeshBasicMaterial(options), [key]);
    useEffect(() => () => material.dispose(), [material]);
    return material;
}

/** Cast and receive the sun's shadow: every lit box and cylinder of the world (the design's `box()` / `cyl()`, M:1511-1512). */
export const SHADOWED = { castShadow: true, receiveShadow: true } as const;
