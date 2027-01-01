/** The triangles of a mesh file as they are read, kept as the one shape they make: no list of them in between. */

import { zUpToYUp } from './mesh/meshFrame';
import type { TriangleSink } from './mesh/triangles';
import { MODEL_LIMITS, withinModelLimit } from './modelLimits';

/** Numbers a triangle takes in each list: three corners of three. */
const NUMBERS = 9;
const FIRST_ROOM = 4_096 * NUMBERS;

/** `list` with at least twice the room, as far as a model may grow. */
function roomier(list: Float32Array<ArrayBuffer>): Float32Array<ArrayBuffer> {
  const wider = new Float32Array(Math.min(list.length * 2, MODEL_LIMITS.triangles * NUMBERS));
  wider.set(list);
  return wider;
}

export interface ShapeWriter extends TriangleSink {
  /** How many triangles were written. */
  count(): number;
  lists(): { positions: Float32Array; normals: Float32Array };
}

/**
 * Writes triangles in the room's frame. Each face is lit on its own, as these formats carry no smoothing. Refuses the file at the first
 * triangle or point over the limit. `upright`: the file has Y up already; `metres`: how long one of its units is.
 */
export function shapeWriter(upright: boolean, metres: number): ShapeWriter {
  let positions = new Float32Array(FIRST_ROOM);
  let normals = new Float32Array(FIRST_ROOM);
  let count = 0;
  const placed = (x: number, y: number, z: number): [number, number, number] => (upright ? [x, y, z] : zUpToYUp([x, y, z]));
  return {
    add(...corners) {
      withinModelLimit('triangles', count + 1);
      const at = count * NUMBERS;
      if (at === positions.length) {
        positions = roomier(positions);
        normals = roomier(normals);
      }
      const a = placed(corners[0], corners[1], corners[2]);
      const b = placed(corners[3], corners[4], corners[5]);
      const c = placed(corners[6], corners[7], corners[8]);
      const [ux, uy, uz] = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
      const [vx, vy, vz] = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
      const [nx, ny, nz] = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
      const length = Math.hypot(nx, ny, nz);
      for (let axis = 0; axis < 3; axis += 1) {
        positions[at + axis] = a[axis]! * metres;
        positions[at + 3 + axis] = b[axis]! * metres;
        positions[at + 6 + axis] = c[axis]! * metres;
      }
      for (let corner = at; corner < at + NUMBERS; corner += 3) {
        // A face without an area gets a direction rather than none.
        normals[corner] = length > 0 ? nx / length : 1;
        normals[corner + 1] = length > 0 ? ny / length : 0;
        normals[corner + 2] = length > 0 ? nz / length : 0;
      }
      count += 1;
    },
    points: (listed) => { withinModelLimit('points', listed); },
    count: () => count,
    lists: () => ({ positions: positions.slice(0, count * NUMBERS), normals: normals.slice(0, count * NUMBERS) }),
  };
}
