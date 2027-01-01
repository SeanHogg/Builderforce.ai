/**
 * A MODEL FILE, JUDGED AND READ, before anything is drawn: which format it is, whether it may be opened, and its parts in the room's
 * frame (Y up, metres). The importer makes a three tree of the answer and the twin writer embeds it, so both see one file alike.
 */

import { meshFormatFromFileName, type MeshFormat } from '@builderforce/creation-canvas-contract';
import { readGlb } from './mesh/glbContainer';
import type { GltfObject, GltfSource } from './mesh/gltfDocument';
import { gltfJsonSteps } from './mesh/gltfStructure';
import { sniffMeshFormat, TRIANGLE_READERS } from './mesh/index';
import { MESH_FRAMES, stepUnitMetres } from './mesh/meshFrame';
import type { Steps } from './mesh/steps';
import { isBinaryStl } from './mesh/triangles';
import { isOverLimit, ModelRefused, withinModelLimit, type ModelWarning } from './modelLimits';
import { checkGltf, checkObj, checkStl, type CheckedGltf, type GltfFacts, type JudgedAs } from './modelPreflight';
import { shapeWriter, type ShapeWriter } from './shapeWriter';
import { lighterOffice } from './twin/lighterOffice';
import { defaultTwinMaterial, type TwinModelParts } from './twin/twinModel';

export interface ModelFile {
  data: ArrayBuffer;
  /** Said by whoever stored it; absent: the name, then the bytes decide. */
  format?: MeshFormat | null;
  fileName?: string;
}

export interface OpenAs extends JudgedAs {
  /** An office that is too much is opened without the models that make it so, rather than not at all. */
  leaveOut?: boolean;
}

/** What the size rests on: the format or the file says it, a usual unit was assumed, or nobody knows. */
export type ModelUnit = 'declared' | 'assumed' | 'none';

export interface OpenedModel {
  format: MeshFormat;
  unit: ModelUnit;
  /** Metres its largest side is brought to, for a file whose unit nobody knows. Null: its real size is kept. */
  fit: number | null;
  facts: GltfFacts;
  /** The names of models an office was opened without, because they are too much for it. */
  left: string[];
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

/** The office without the models that are too much for it, or null when that does not help. `refused`: why the whole of it may not be opened. */
function* openLighter(document: GltfObject, bin: Uint8Array | null, as: OpenAs, refused: ModelRefused): Steps<(CheckedGltf & { left: string[] }) | null> {
  try {
    const lighter = yield* lighterOffice(document, bin);
    if (!lighter) return null;
    const { source, roots, facts } = yield* checkGltf(lighter.document, bin, as);
    // What may not even be opened whole may not stand as one piece.
    return { source, roots, facts: { ...facts, overAsPiece: refused }, left: lighter.left };
  } catch (error) {
    // The first refusal is the one about the file as the person has it.
    if (error instanceof ModelRefused) return null;
    throw error;
  }
}

function* openGltf(data: ArrayBuffer, format: 'glb' | 'gltf', as: OpenAs): Steps<OpenedModel> {
  const parts = format === 'glb' ? readGlb(data) : { json: textOf(data), bin: null };
  yield;
  // One that is refused here is refused for good: leaving models out of it would be reading it.
  const document = parts && (yield* gltfJsonSteps(parts.json));
  if (!document) throw new ModelRefused('malformed');
  yield;
  const opened = ({ source, roots, facts }: CheckedGltf, left: string[] = []): OpenedModel => (
    { format, unit: 'declared', fit: null, facts, left, content: { kind: 'gltf', source, roots } });
  try {
    return opened(yield* checkGltf(document, parts.bin, as));
  } catch (error) {
    const lighter = as.leaveOut && !as.asPiece && isOverLimit(error) ? yield* openLighter(document, parts.bin, as, error) : null;
    if (!lighter) throw error;
    return opened(lighter, lighter.left);
  }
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
    facts: { triangles: shape.count(), nodes: 1, partsAsOne: 1, overAsPiece: null, textures: 0, pixels: 0, warnings },
    left: [],
    content: { kind: 'mesh', parts: meshParts(shape) },
  };
}

/** Open a model file in steps. Throws `ModelRefused` with the reason it may not be used. A glTF is only judged: its triangles are read by three. */
export function* openModelSteps({ data, format, fileName }: ModelFile, as: OpenAs = {}): Steps<OpenedModel> {
  withinModelLimit('bytes', data.byteLength);
  const sniffed = sniffMeshFormat(data);
  // A GLB says so in its first bytes, whatever its name claims.
  const known = sniffed === 'glb' ? sniffed : format ?? (fileName ? meshFormatFromFileName(fileName) : null) ?? sniffed;
  if (!known) throw new ModelRefused('unsupported-format');
  return known === 'glb' || known === 'gltf' ? yield* openGltf(data, known, as) : yield* openMesh(data, known);
}
