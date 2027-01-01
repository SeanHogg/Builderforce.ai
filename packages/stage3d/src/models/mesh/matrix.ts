/** The 4×4 arithmetic a mesh reader needs, without three: the preview reader runs on the server and in the light web chunks. */

import { numbers, type GltfObject } from './gltfDocument';

/** Column-major, as glTF stores it. */
export type Matrix = readonly number[];
export const IDENTITY: Matrix = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];

/** Column-major 4×4 multiply, matching glTF's own matrix convention. */
export function multiply(a: Matrix, b: Matrix): Matrix {
  const out = new Array<number>(16).fill(0);
  for (let column = 0; column < 4; column += 1) {
    for (let row = 0; row < 4; row += 1) {
      out[column * 4 + row] = a[row]! * b[column * 4]!
        + a[4 + row]! * b[column * 4 + 1]!
        + a[8 + row]! * b[column * 4 + 2]!
        + a[12 + row]! * b[column * 4 + 3]!;
    }
  }
  return out;
}

export function transformPoint(matrix: Matrix, [x, y, z]: readonly [number, number, number]): [number, number, number] {
  return [
    matrix[0]! * x + matrix[4]! * y + matrix[8]! * z + matrix[12]!,
    matrix[1]! * x + matrix[5]! * y + matrix[9]! * z + matrix[13]!,
    matrix[2]! * x + matrix[6]! * y + matrix[10]! * z + matrix[14]!,
  ];
}

/** A node's own placement: its matrix, or its translation, rotation and scale. */
export function nodeMatrix(node: GltfObject): Matrix {
  if (Array.isArray(node.matrix)) return numbers(node.matrix, 16, IDENTITY);
  const [tx, ty, tz] = numbers(node.translation, 3, [0, 0, 0]);
  const [qx, qy, qz, qw] = numbers(node.rotation, 4, [0, 0, 0, 1]);
  const scale = numbers(node.scale, 3, [1, 1, 1]);
  const rotation = [
    1 - 2 * (qy! * qy! + qz! * qz!), 2 * (qx! * qy! + qz! * qw!), 2 * (qx! * qz! - qy! * qw!), 0,
    2 * (qx! * qy! - qz! * qw!), 1 - 2 * (qx! * qx! + qz! * qz!), 2 * (qy! * qz! + qx! * qw!), 0,
    2 * (qx! * qz! + qy! * qw!), 2 * (qy! * qz! - qx! * qw!), 1 - 2 * (qx! * qx! + qy! * qy!), 0,
    tx!, ty!, tz!, 1,
  ];
  return rotation.map((value, index) => (index < 12 ? value * scale[Math.floor(index / 4)]! : value));
}
