import { BoxGeometry, BufferAttribute, BufferGeometry } from 'three';

type Vector = [number, number, number];
interface BodyPart { part: 'head' | 'eye' | 'body'; at: Vector; size: Vector; light: number }

/** Shared proportions of the local walker, remote peers, and every instanced world agent. */
export const AVATAR_BODY: readonly BodyPart[] = [
    { part: 'head', at: [0, .65, 0], size: [.55, .55, .55], light: 1 },
    { part: 'eye', at: [-.13, .70, -.29], size: [.1, .12, .04], light: .18 },
    { part: 'eye', at: [.13, .70, -.29], size: [.1, .12, .04], light: .18 },
    { part: 'body', at: [0, .05, 0], size: [.6, .65, .32], light: .82 },
    { part: 'body', at: [-.43, .08, 0], size: [.22, .6, .28], light: .74 },
    { part: 'body', at: [.43, .08, 0], size: [.22, .6, .28], light: .74 },
    { part: 'body', at: [-.16, -.60, 0], size: [.24, .7, .3], light: .65 },
    { part: 'body', at: [.16, -.60, 0], size: [.24, .7, .3], light: .65 },
];
export const AVATAR_FOOT_OFFSET = .95;

/** One body geometry for every avatar instance. Vertex luminance separates its head, eyes and limbs. */
export function agentGeometry(unit: number) {
    const box = new BoxGeometry(1, 1, 1);
    const corners = box.index!, position = box.getAttribute('position'), normal = box.getAttribute('normal');
    const positions = new Float32Array(AVATAR_BODY.length * corners.count * 3), colors = new Float32Array(positions.length);
    AVATAR_BODY.forEach(({ at: [x, y, z], size: [width, height, depth], light }, part) => {
        for (let i = 0; i < corners.count; i++) {
            const vertex = corners.getX(i), offset = (part * corners.count + i) * 3;
            positions[offset] = (x + width * position.getX(vertex)) * unit;
            positions[offset + 1] = (y + AVATAR_FOOT_OFFSET + height * position.getY(vertex)) * unit;
            positions[offset + 2] = (z + depth * position.getZ(vertex)) * unit;
            const tone = light * (.8 + .18 * normal.getY(vertex) - .08 * normal.getX(vertex));
            colors.fill(tone, offset, offset + 3);
        }
    });
    box.dispose();
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(positions, 3));
    geometry.setAttribute('color', new BufferAttribute(colors, 3));
    return geometry;
}
