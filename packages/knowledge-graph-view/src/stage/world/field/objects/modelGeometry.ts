/**
 * A model as the few meshes that draw every copy of it: its parts joined into one geometry for each way of drawing them (lit or a
 * light of its own, in the object's colour or in one of its own, small or not). However many objects stand on the board, a model
 * costs this many draws. Pure three.js; the caller disposes the geometries.
 */

import { BufferAttribute, CircleGeometry, type BufferGeometry } from 'three';
import { mergeSolids, type MergedGeometry } from '../../solids/mergeSolids';
import { isOwn, type ModelPart, type ModelTone } from './objectModels';

export interface ModelLayer {
    readonly key: string;
    /** It takes the colour of the object. */
    readonly own: boolean;
    readonly unlit: boolean;
    /** It is left out from afar. */
    readonly small: boolean;
    readonly merged: MergedGeometry<ModelTone>;
}

export function modelLayers(parts: readonly ModelPart[]): ModelLayer[] {
    const layers = new Map<string, { own: boolean; unlit: boolean; small: boolean; parts: ModelPart[] }>();
    for (const part of parts) {
        const own = isOwn(part.tone), unlit = part.unlit === true, small = part.small === true;
        const key = `${own ? 'own' : 'same'}${unlit ? '-unlit' : ''}${small ? '-small' : ''}`;
        const layer = layers.get(key);
        if (layer) layer.parts.push(part); else layers.set(key, { own, unlit, small, parts: [part] });
    }
    return [...layers].map(([key, { parts: solids, ...how }]) => ({ key, ...how, merged: mergeSolids(solids) }));
}

/** How strong the glow is in the middle: the design's five faint discs, one over the other. */
const GLOW_STRENGTH = 0.38;

/** The glow on the ground, one unit wide from its middle, fading to nothing at its edge. */
export function glowGeometry(): BufferGeometry {
    const disc = new CircleGeometry(1, 48).rotateX(-Math.PI / 2), count = disc.getAttribute('position').count;
    const tones = new Float32Array(count * 4).fill(1);
    for (let i = 0; i < count; i += 1) tones[i * 4 + 3] = i === 0 ? GLOW_STRENGTH : 0;
    return disc.setAttribute('color', new BufferAttribute(tones, 4));
}
