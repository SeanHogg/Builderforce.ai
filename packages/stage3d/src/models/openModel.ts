/**
 * A MODEL FILE, JUDGED AND READ, before anything is drawn: which format it is, whether it may be opened, and its parts in the room's
 * frame (Y up, metres). The importer makes a three tree of the answer and the twin writer embeds it, so both see one file alike.
 */

import { meshFormatFromFileName, type MeshFormat } from '@builderforce/creation-canvas-contract';
import { readGlb } from './mesh/glbContainer';
import type { GltfSource } from './mesh/gltfDocument';
import { gltfJson } from './mesh/gltfTriangles';
import { parseMeshTriangles, sniffMeshFormat, type GeometryTriangle } from './mesh/index';
import { MESH_FRAMES, stepUnitMetres, zUpToYUp } from './mesh/meshFrame';
import { ModelRefused, withinModelLimit, type ModelWarning } from './modelLimits';
import { checkGltf, checkObj, checkStl, type GltfFacts } from './modelPreflight';
import { defaultTwinMaterial, type TwinModelParts } from './twin/twinModel';

export interface ModelFile {
  data: ArrayBuffer;
  /** Said by whoever stored it; absent: the name, then the bytes decide. */
  format?: MeshFormat | null;
  fileName?: string;
}

/** What the size rests on: the format or the file says it, a usual unit was assumed, or nobody knows. */
export type ModelUnit = 'declared' | 'assumed' | 'none';

export interface OpenedModel {
  format: MeshFormat;
  unit: ModelUnit;
  /** Metres its largest side is brought to, for a file whose unit nobody knows. Null: its real size is kept. */
  fit: number | null;
  facts: GltfFacts;
  /** A glTF keeps its document (materials, names, structure); every other format is one shape. */
  content: { kind: 'gltf'; source: GltfSource; roots: readonly number[] } | { kind: 'mesh'; parts: TwinModelParts };
}

/** A model without a unit is first drawn this big; the person scales it from there. */
const UNKNOWN_SIZE = 1;
/** What CAD writes when a STEP file does not say. */
const STEP_USUAL_UNIT = 0.001;

const textOf = (data: ArrayBuffer): string => new TextDecoder().decode(data);

/** The checks a format allows before it is read. */
const COUNTED: Partial<Record<MeshFormat, (data: ArrayBuffer) => void>> = { stl: checkStl, obj: checkObj };

/** The triangles as one shape in the room's frame. Each face is lit on its own, as these formats carry no smoothing. */
function meshParts(triangles: readonly GeometryTriangle[], upright: boolean, metres: number): TwinModelParts {
  const positions = new Float32Array(triangles.length * 9);
  const normals = new Float32Array(triangles.length * 9);
  triangles.forEach(({ vertices }, index) => {
    const [a, b, c] = vertices.map((vertex) => (upright ? vertex : zUpToYUp(vertex))) as [number, number, number][];
    const [ux, uy, uz] = [b![0] - a![0], b![1] - a![1], b![2] - a![2]];
    const [vx, vy, vz] = [c![0] - a![0], c![1] - a![1], c![2] - a![2]];
    const normal = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
    const length = Math.hypot(...normal);
    const unit = length > 0 ? normal.map((part) => part / length) : [1, 0, 0];
    [a!, b!, c!].forEach((corner, at) => {
      positions.set(corner.map((value) => value * metres), index * 9 + at * 3);
      normals.set(unit, index * 9 + at * 3);
    });
  });
  return {
    nodes: [{ name: '', parent: null, position: [0, 0, 0], rotation: [0, 0, 0, 1], scale: [1, 1, 1], mesh: 0 }],
    meshes: [{ positions, normals, material: 0 }],
    materials: [{ ...defaultTwinMaterial(), color: [0.8, 0.8, 0.8, 1], metalness: 0, doubleSided: true }],
    images: [],
  };
}

function openGltf(data: ArrayBuffer, format: 'glb' | 'gltf'): OpenedModel {
  const parts = format === 'glb' ? readGlb(data) : { json: textOf(data), bin: null };
  const document = parts && gltfJson(parts.json);
  if (!document) throw new ModelRefused('malformed');
  const { source, roots, facts } = checkGltf(document, parts.bin);
  return { format, unit: 'declared', fit: null, facts, content: { kind: 'gltf', source, roots } };
}

function openMesh(data: ArrayBuffer, format: Exclude<MeshFormat, 'glb' | 'gltf'>): OpenedModel {
  COUNTED[format]?.(data);
  const triangles = parseMeshTriangles(data, format);
  withinModelLimit('triangles', triangles.length);
  if (triangles.length === 0) throw new ModelRefused('no-geometry');
  const frame = MESH_FRAMES[format];
  const said = frame.metres === 'declared' ? stepUnitMetres(textOf(data)) : frame.metres;
  const unit: ModelUnit = said !== null ? 'declared' : frame.metres === 'declared' ? 'assumed' : 'none';
  const warnings: ModelWarning[] = [...(frame.axisIsSpecified ? [] : ['axis-assumed' as const]), ...(unit === 'declared' ? [] : ['no-units' as const])];
  return {
    format, unit, fit: unit === 'none' ? UNKNOWN_SIZE : null,
    facts: { triangles: triangles.length, nodes: 1, textures: 0, warnings },
    content: { kind: 'mesh', parts: meshParts(triangles, frame.up === 'y', said ?? (unit === 'assumed' ? STEP_USUAL_UNIT : 1)) },
  };
}

/** Open a model file. Throws `ModelRefused` with the reason it may not be used. */
export function openModel({ data, format, fileName }: ModelFile): OpenedModel {
  withinModelLimit('bytes', data.byteLength);
  const sniffed = sniffMeshFormat(data);
  // A GLB says so in its first bytes, whatever its name claims.
  const known = sniffed === 'glb' ? sniffed : format ?? (fileName ? meshFormatFromFileName(fileName) : null) ?? sniffed;
  if (!known) throw new ModelRefused('unsupported-format');
  return known === 'glb' || known === 'gltf' ? openGltf(data, known) : openMesh(data, known);
}
