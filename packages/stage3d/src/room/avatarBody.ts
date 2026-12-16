import { BoxGeometry, BufferAttribute, BufferGeometry, Euler, Matrix4, Quaternion, Vector3 } from 'three';

type Vector = [number, number, number];
/** The joint a part turns with. `root` parts (the torso) never turn on their own. */
export type AvatarJoint = 'root' | 'head' | 'armL' | 'armR' | 'legL' | 'legR';
interface BodyPart { part: 'head' | 'eye' | 'body'; joint: AvatarJoint; at: Vector; size: Vector; light: number }

/** Shared proportions of the local walker, remote peers, and every world agent. `at` is the part's centre in the body. */
export const AVATAR_BODY: readonly BodyPart[] = [
    { part: 'head', joint: 'head', at: [0, .65, 0], size: [.55, .55, .55], light: 1 },
    { part: 'eye', joint: 'head', at: [-.13, .70, -.29], size: [.1, .12, .04], light: .18 },
    { part: 'eye', joint: 'head', at: [.13, .70, -.29], size: [.1, .12, .04], light: .18 },
    { part: 'body', joint: 'root', at: [0, .05, 0], size: [.6, .65, .32], light: .82 },
    { part: 'body', joint: 'armL', at: [-.43, .08, 0], size: [.22, .6, .28], light: .74 },
    { part: 'body', joint: 'armR', at: [.43, .08, 0], size: [.22, .6, .28], light: .74 },
    { part: 'body', joint: 'legL', at: [-.16, -.60, 0], size: [.24, .7, .3], light: .65 },
    { part: 'body', joint: 'legR', at: [.16, -.60, 0], size: [.24, .7, .3], light: .65 },
];
export const AVATAR_FOOT_OFFSET = .95;

/** Where each joint turns, in the body (the mockup's shoulder and hip pivots, M:1733). */
export const AVATAR_PIVOT: Readonly<Record<AvatarJoint, Vector>> = {
    root: [0, 0, 0],
    head: [0, .65, 0],
    armL: [-.43, .36, 0],
    armR: [.43, .36, 0],
    legL: [-.16, -.27, 0],
    legR: [.16, -.27, 0],
};

/** Parts per figure: one instance each in a per-part instanced draw. */
export const AVATAR_PART_COUNT = AVATAR_BODY.length;

/** A figure's joint angles in radians. Limbs swing about X; the head nods (X) and turns (Y). */
export interface AvatarJointAngles {
    headX: number;
    headY: number;
    armL: number;
    armR: number;
    legL: number;
    legR: number;
}

/** How one figure stands: its joints, how far it is lowered (sitting, body units) and its size. */
export interface AvatarPose {
    limbs: AvatarJointAngles;
    drop: number;
    scale: number;
}

const ONE = new Vector3(1, 1, 1);
const scratch = {
    fig: new Matrix4(), joint: new Matrix4(), part: new Matrix4(), out: new Matrix4(), size: new Matrix4(),
    q: new Quaternion(), e: new Euler(0, 0, 0, 'YXZ'), v: new Vector3(),
};

function jointRotation(joint: AvatarJoint, limbs: AvatarJointAngles): Quaternion {
    const { e, q } = scratch;
    if (joint === 'head') e.set(limbs.headX, limbs.headY, 0);
    else if (joint === 'root') e.set(0, 0, 0);
    else e.set(limbs[joint], 0, 0);
    return q.setFromEuler(e);
}

/**
 * The jointed figure: one matrix per part of `AVATAR_BODY`, in its order, for a unit box scaled to the part. `root`
 * places the figure's feet (translation, yaw and the world unit). Each part turns about its joint's pivot, so a
 * per-part instanced draw (one unit box for every part of every figure) keeps the merged body's single draw call.
 */
export function composeAvatarParts(root: Matrix4, pose: AvatarPose, write: (part: number, matrix: Matrix4) => void): void {
    const { fig, joint, part, out, size, v } = scratch;
    fig.makeScale(pose.scale, pose.scale, pose.scale).setPosition(0, (AVATAR_FOOT_OFFSET - pose.drop) * pose.scale, 0).premultiply(root);
    AVATAR_BODY.forEach(({ joint: name, at, size: [w, h, d] }, index) => {
        const pivot = AVATAR_PIVOT[name];
        joint.compose(v.set(pivot[0], pivot[1], pivot[2]), jointRotation(name, pose.limbs), ONE);
        part.makeTranslation(at[0] - pivot[0], at[1] - pivot[1], at[2] - pivot[2]);
        size.makeScale(w, h, d);
        out.multiplyMatrices(fig, joint).multiply(part).multiply(size);
        write(index, out);
    });
}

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
