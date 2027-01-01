/** Small model files built in code, for the engine's tests. */

import { writeGlb } from '../mesh/glbContainer';
import type { GltfObject } from '../mesh/gltfDocument';
import { ModelRefused, type ModelRefusal } from '../modelLimits';

export const textFile = (text: string): ArrayBuffer => new TextEncoder().encode(text).buffer as ArrayBuffer;

/** One triangle 1 m wide, 2 m tall and 0.5 m deep. */
const TRIANGLE = new Float32Array([0, 0, 0, 1, 0, 0, 0, 2, 0.5]);
export const TRIANGLE_BYTES = new Uint8Array(TRIANGLE.buffer);

/** A glTF document that shows the triangle once, with any of its parts replaced. */
export function triangleDocument(extra: GltfObject = {}): GltfObject {
  return {
    asset: { version: '2.0' },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ name: 'Tower', mesh: 0 }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 }, material: 0 }] }],
    materials: [{ name: 'Brick', pbrMetallicRoughness: { baseColorFactor: [1, 0, 0, 1], metallicFactor: 0, roughnessFactor: 0.5 } }],
    accessors: [{ bufferView: 0, componentType: 5126, count: 3, type: 'VEC3', min: [0, 0, 0], max: [1, 2, 0.5] }],
    bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: TRIANGLE_BYTES.byteLength }],
    buffers: [{ byteLength: TRIANGLE_BYTES.byteLength }],
    ...extra,
  };
}

export const triangleGlb = (extra?: GltfObject): ArrayBuffer => writeGlb(triangleDocument(extra), TRIANGLE_BYTES);

type Corner = readonly [number, number, number];

/** A shape 1 × 2 × 4 in the file's own x, y and z. */
export const UNEVEN: readonly [Corner, Corner, Corner] = [[0, 0, 0], [1, 2, 0], [0, 0, 4]];

export const stlFile = (corners: readonly Corner[] = UNEVEN): ArrayBuffer => textFile(
  `solid part\nfacet normal 0 0 1\nouter loop\n${corners.map((corner) => `vertex ${corner.join(' ')}`).join('\n')}\nendloop\nendfacet\nendsolid part\n`,
);
export const objFile = (corners: readonly Corner[] = UNEVEN): ArrayBuffer => textFile(`${corners.map((corner) => `v ${corner.join(' ')}`).join('\n')}\nf 1 2 3\n`);
export const stepFile = (unit = '', corners: readonly Corner[] = UNEVEN): ArrayBuffer => textFile(
  `ISO-10303-21;\nDATA;\n${unit}\n#10=COORDINATES_LIST('',3,(${corners.map((corner) => `(${corner.join(',')})`).join(',')}));\n`
    + "#11=TRIANGULATED_FACE_SET('',#10,$,$,((1,2,3)));\nENDSEC;\nEND-ISO-10303-21;",
);

/** The start of a PNG: all a size check reads. */
export function pngBytes(width: number, height: number): Uint8Array {
  const bytes = new Uint8Array(28);
  bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]);
  const view = new DataView(bytes.buffer);
  view.setUint32(16, width);
  view.setUint32(20, height);
  return bytes;
}

/** A `data:` URI of the bytes. */
export const dataUri = (bytes: Uint8Array, mimeType: string): string => `data:${mimeType};base64,${btoa(String.fromCharCode(...bytes))}`;

/** What the engine refused, or a failed test when it did not. */
export function refusalOf(open: () => unknown): { code: ModelRefusal; detail: ModelRefused['detail'] } {
  try {
    open();
  } catch (error) {
    if (error instanceof ModelRefused) return { code: error.code, detail: error.detail };
    throw error;
  }
  throw new Error('the file was not refused');
}
