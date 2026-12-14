import type { Placement } from '../stage/types';

type Plane = Placement['planes'][number];
const kinds: readonly Plane['kind'][] = ['band', 'partition', 'lifeline', 'room', 'disc'];
const STRIDE = 10;

export type WirePlacement = Omit<Placement, 'planes'> & { planes: Plane[] | Float64Array };

/** Transfer the many boxes of a city as one buffer. Preserve double-precision coordinates. */
export function packPlacement(scene: Placement): WirePlacement {
    if (scene.planes.length < 4) return scene;
    const planes = new Float64Array(scene.planes.length * STRIDE);
    scene.planes.forEach((plane, i) => {
        const at = i * STRIDE;
        planes.set(plane.min, at);
        planes.set(plane.max, at + 3);
        planes[at + 6] = kinds.indexOf(plane.kind);
        planes[at + 7] = plane.tone;
        planes[at + 8] = plane.edge ?? NaN;
        planes[at + 9] = plane.wireframe === undefined ? NaN : Number(plane.wireframe);
    });
    return { ...scene, planes };
}

export function unpackPlacement(wire: WirePlacement): Placement {
    const packed = wire.planes;
    if (Array.isArray(packed)) return { ...wire, planes: packed };
    const planes: Plane[] = [];
    for (let at = 0; at < packed.length; at += STRIDE) {
        const edge = packed[at + 8]!, outline = packed[at + 9]!;
        planes.push({
            min: [packed[at]!, packed[at + 1]!, packed[at + 2]!],
            max: [packed[at + 3]!, packed[at + 4]!, packed[at + 5]!],
            kind: kinds[packed[at + 6]!]!, tone: packed[at + 7]!,
            ...(!Number.isNaN(edge) ? { edge } : {}),
            ...(!Number.isNaN(outline) ? { wireframe: Boolean(outline) } : {}),
        });
    }
    return { ...wire, planes };
}
