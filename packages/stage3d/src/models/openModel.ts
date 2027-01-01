/**
 * A MODEL FILE, JUDGED AND READ, before anything is drawn: which format it is, whether it may be opened, and its parts in the room's
 * frame (Y up, metres). The importer makes a three tree of the answer and the twin writer embeds it, so both see one file alike.
 */

import { meshFormatFromFileName, type MeshFormat } from '@builderforce/creation-canvas-contract';
import { readGlb } from './mesh/glbContainer';
import type { GltfSource } from './mesh/gltfDocument';
import { gltfJson } from './mesh/gltfTriangles';
import { sniffMeshFormat, TRIANGLE_READERS } from './mesh/index';
import { MESH_FRAMES, stepUnitMetres } from './mesh/meshFrame';
import { finish, type Steps } from './mesh/steps';
import { isBinaryStl } from './mesh/triangles';
import { ModelRefused, withinModelLimit, type ModelWarning } from './modelLimits';
import { checkGltf, checkObj, checkStl, type GltfFacts } from './modelPreflight';
import { shapeWriter, type ShapeWriter } from './shapeWriter';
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

type MeshOnly = Exclude<MeshFormat, 'glb' | 'gltf'>;

/** The check a format allows before it is read, if any. `text`: null for a binary STL. */
function countFirst(data: ArrayBuffer, text: string | null, format: MeshOnly): Steps<void> | null {
  if (format === 'stl') return checkStl(data, text);
  return format === 'obj' && text !== null ? checkObj(text) : null;
}

/** A whole file that is one shape. */
function meshParts(shape: ShapeWriter): TwinModelParts {
  return {
    nodes: [{ name: '', parent: null, position: [0, 0, 0], rotation: [0, 0, 0, 1], scale: [1, 1, 1], mesh: 0 }],
    meshes: [{ ...shape.lists(), material: 0 }],
    materials: [{ ...defaultTwinMaterial(), color: [0.8, 0.8, 0.8, 1], metalness: 0, doubleSided: true }],
    images: [],
  };
}

function* openGltf(data: ArrayBuffer, format: 'glb' | 'gltf'): Steps<OpenedModel> {
  const parts = format === 'glb' ? readGlb(data) : { json: textOf(data), bin: null };
  yield;
  const document = parts && gltfJson(parts.json);
  if (!document) throw new ModelRefused('malformed');
  yield;
  const { source, roots, facts } = yield* checkGltf(document, parts.bin);
  return { format, unit: 'declared', fit: null, facts, content: { kind: 'gltf', source, roots } };
}

function* openMesh(data: ArrayBuffer, format: MeshOnly): Steps<OpenedModel> {
  // Decoded once: it is counted, asked for its unit and read from the same text.
  const text = format === 'stl' && isBinaryStl(data) ? null : textOf(data);
  const counting = countFirst(data, text, format);
  if (counting) yield* counting;
  yield;
  const frame = MESH_FRAMES[format];
  const said = frame.metres === 'declared' ? stepUnitMetres(text ?? '') : frame.metres;
  const unit: ModelUnit = said !== null ? 'declared' : frame.metres === 'declared' ? 'assumed' : 'none';
  const shape = shapeWriter(frame.up === 'y', said ?? (unit === 'assumed' ? STEP_USUAL_UNIT : 1));
  yield* TRIANGLE_READERS[format](data, shape, text ?? undefined);
  if (shape.count() === 0) throw new ModelRefused('no-geometry');
  const warnings: ModelWarning[] = [...(frame.axisIsSpecified ? [] : ['axis-assumed' as const]), ...(unit === 'declared' ? [] : ['no-units' as const])];
  return {
    format, unit, fit: unit === 'none' ? UNKNOWN_SIZE : null,
    facts: { triangles: shape.count(), nodes: 1, partsAsOne: 1, textures: 0, warnings },
    content: { kind: 'mesh', parts: meshParts(shape) },
  };
}

/** Open a model file at once. Throws `ModelRefused` with the reason it may not be used. */
export const openModel = (file: ModelFile): OpenedModel => finish(openModelSteps(file));

/** The same in steps, for a page that stays alive meanwhile. A glTF is only judged: its triangles are read by three. */
export function* openModelSteps({ data, format, fileName }: ModelFile): Steps<OpenedModel> {
  withinModelLimit('bytes', data.byteLength);
  const sniffed = sniffMeshFormat(data);
  // A GLB says so in its first bytes, whatever its name claims.
  const known = sniffed === 'glb' ? sniffed : format ?? (fileName ? meshFormatFromFileName(fileName) : null) ?? sniffed;
  if (!known) throw new ModelRefused('unsupported-format');
  return known === 'glb' || known === 'gltf' ? yield* openGltf(data, known) : yield* openMesh(data, known);
}
