/**
 * WHICH WAY IS UP AND HOW LONG IS ONE, per format. glTF says both: Y up, metres. The other formats do not carry them, so each has
 * the convention its tools write: STL and STEP come out of CAD with Z up, OBJ out of modelling tools with Y up; a STEP file names
 * its unit, and an STL or OBJ has none at all. The room stands in glTF's frame, so every model is turned into that one.
 */

import type { MeshFormat } from '@builderforce/creation-canvas-contract';
import type { GeometryTriangle } from './triangles';

export interface MeshFrame {
  up: 'y' | 'z';
  /** Metres in one of the file's units. `declared`: the file says (`stepUnitMetres`). Null: nobody knows, the size must be chosen. */
  metres: number | 'declared' | null;
  /** The format's own specification fixes the axis; otherwise it is a convention, and a file may break it. */
  axisIsSpecified: boolean;
}

export const MESH_FRAMES: Readonly<Record<MeshFormat, MeshFrame>> = {
  glb: { up: 'y', metres: 1, axisIsSpecified: true },
  gltf: { up: 'y', metres: 1, axisIsSpecified: true },
  obj: { up: 'y', metres: null, axisIsSpecified: false },
  stl: { up: 'z', metres: null, axisIsSpecified: false },
  step: { up: 'z', metres: 'declared', axisIsSpecified: false },
};

type Point = [number, number, number];

/** A point of a Z-up file in the room's Y-up frame: a quarter turn about X, so nothing is mirrored. */
export const zUpToYUp = ([x, y, z]: readonly [number, number, number]): Point => [x, z, 0 - y];
/** The inverse: a Y-up point in a Z-up frame. */
export const yUpToZUp = ([x, y, z]: readonly [number, number, number]): Point => [x, 0 - z, y];

/** The triangles in the Z-up frame the flat preview draws (`meshPreviewSvg`), so a glTF or OBJ does not lie on its side there. */
export function zUpTriangles(triangles: GeometryTriangle[], format: MeshFormat): GeometryTriangle[] {
  return MESH_FRAMES[format].up === 'z' ? triangles : triangles.map(({ vertices }) => ({ vertices: vertices.map(yUpToZUp) }));
}

const SI_PREFIXES: Readonly<Record<string, number>> = { '': 1, MILLI: 1e-3, CENTI: 1e-2, DECI: 1e-1, MICRO: 1e-6, KILO: 1e3 };
const NAMED_UNITS: Readonly<Record<string, number>> = { INCH: 0.0254, FOOT: 0.3048, YARD: 0.9144 };

/**
 * Metres in one unit of a STEP file: an inch or foot it is converted from, else its SI length unit. Null when it names none.
 * A converted file also lists the SI unit it is defined by, so the named one is asked first.
 */
export function stepUnitMetres(source: string): number | null {
  const named = /CONVERSION_BASED_UNIT\s*\(\s*'\s*(INCH|FOOT|YARD)/i.exec(source);
  if (named) return NAMED_UNITS[named[1]!.toUpperCase()]!;
  const si = /SI_UNIT\s*\(\s*(?:\$|\.(MILLI|CENTI|DECI|MICRO|KILO)\.)\s*,\s*\.METRE\.\s*\)/i.exec(source);
  return si ? SI_PREFIXES[(si[1] ?? '').toUpperCase()]! : null;
}
