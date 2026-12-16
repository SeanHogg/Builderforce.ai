/**
 * THE instance-matrix writer for every instanced mesh on the stage (figures, effects, landmark repeats, lot storeys, the
 * construction boxes, the plaza): a place, a turn and a scale composed into ONE module-level scratch matrix — no
 * allocation per copy, per frame — then written into the mesh, and the mesh's count and upload flag set once at the end.
 */

import { Matrix4, Quaternion, Vector3, type InstancedMesh } from 'three';

const UP = new Vector3(0, 1, 0);
const scratch = { m: new Matrix4(), q: new Quaternion(), p: new Vector3(), s: new Vector3() };

/** A turn: radians about the vertical (yaw), or a ready quaternion (a ring laid flat). */
export type InstanceTurn = number | Quaternion;

/**
 * The matrix of a copy at (`x`, `y`, `z`), turned by `turn`, scaled `sx` × `sy` × `sz` (one value scales evenly).
 * Returns the module's scratch matrix: read or copy it before the next call.
 */
export function composeInstance(x: number, y: number, z: number, turn: InstanceTurn = 0, sx = 1, sy = sx, sz = sx): Matrix4 {
    const { m, q, p, s } = scratch;
    if (typeof turn === 'number') q.setFromAxisAngle(UP, turn); else q.copy(turn);
    return m.compose(p.set(x, y, z), q, s.set(sx, sy, sz));
}

/** Writes copy `i` of `mesh` (see {@link composeInstance}). */
export function writeInstance(mesh: InstancedMesh, i: number, x: number, y: number, z: number, turn: InstanceTurn = 0, sx = 1, sy = sx, sz = sx): void {
    mesh.setMatrixAt(i, composeInstance(x, y, z, turn, sx, sy, sz));
}

/** Draws the first `count` copies and uploads the matrices written this pass. */
export function finishInstances(mesh: InstancedMesh, count: number): void {
    mesh.count = count;
    mesh.instanceMatrix.needsUpdate = true;
}
