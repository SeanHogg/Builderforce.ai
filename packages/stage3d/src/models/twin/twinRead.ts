/**
 * READING OUR OWN ARRANGEMENT BACK out of a GLB. The file may have been through another tool or another person, so nothing in it is
 * taken on trust: every field is read by the rules a stored room design is read by, and a piece somebody moved in Blender stands
 * where they put it, not where our note says it was.
 */

import {
  MAX_FURNITURE, ROOM_FURNITURE_KINDS, ROOM_NESTED_REACH, ROOM_STRUCTURE_LIMITS, canvasRoomDesignFrom, isAroundOffice, isDataClassification, roomLayersFrom,
  roomLevelsFrom, roomPieceBindingFrom, roomSafeUrl, roomStructureId, withSoundRoomStructure,
  type DataClassification, type RoomFurnitureKind,
} from '@builderforce/creation-canvas-contract';
import { isObject, numbers, type GltfObject, type GltfSource } from '../mesh/gltfDocument';
import { nodeChildren, sceneRoots } from '../mesh/gltfTriangles';
import type { Steps } from '../mesh/steps';
import { readingBudget, type ModelWarning } from '../modelLimits';
import { TWIN_PIECE_PRIVATE, type TwinClassified, type TwinDocument, type TwinField, type TwinPiece } from './twinDocument';
import { twinExtrasOf, twinSceneIn } from './twinFile';
import type { TwinModel } from './twinModel';
import { nodePlace } from './nodePlace';
import { readModelParts } from './twinModelRead';
import { readTwinWorld, TWIN_WORLD_MAX } from './twinWorld';

const MAX_TEXT = 2_000;
const MAX_FIELDS = 100;
/** Metres or radians another tool may be off by when it only wrote our numbers back. */
const UNMOVED = 1e-4;

const text = (value: unknown, max = MAX_TEXT): string | undefined => (typeof value === 'string' && value.length > 0 ? value.slice(0, max) : undefined);
const clamp = (value: number, min: number, max: number): number => Math.min(max, Math.max(min, value));
const near = (a: readonly number[], b: readonly number[]): boolean => a.every((value, index) => Math.abs(value - b[index]!) <= UNMOVED);

function classifiedFrom<Field extends string>(value: unknown, fields: readonly Field[]): { classified?: TwinClassified<Field> } {
  if (!isObject(value)) return {};
  const known = fields.filter((field) => isDataClassification(value[field])).map((field) => [field, value[field] as DataClassification] as const);
  return known.length ? { classified: Object.fromEntries(known) as TwinClassified<Field> } : {};
}

function fieldsFrom(value: unknown): { fields?: TwinField[] } {
  const fields = (Array.isArray(value) ? value as unknown[] : []).slice(0, MAX_FIELDS).flatMap((entry): TwinField[] => {
    const key = isObject(entry) ? text(entry.key) : undefined;
    if (!isObject(entry) || !key || typeof entry.value !== 'string') return [];
    return [{ key, value: entry.value.slice(0, MAX_TEXT), ...(isDataClassification(entry.classification) ? { classification: entry.classification } : {}) }];
  });
  return fields.length ? { fields } : {};
}

/** Each of a list's entries with the privacy its own raw entry gave its name. */
function withClassifiedNames<T extends { id: string }>(read: T[], raw: unknown): (T & { classified?: TwinClassified<'name'> })[] {
  const marks = new Map((Array.isArray(raw) ? raw as unknown[] : []).filter(isObject).map((entry) => [entry.id, entry.classified]));
  return read.map((entry) => ({ ...entry, ...classifiedFrom(marks.get(entry.id), ['name']) }));
}

/** Where the piece stands: our exact numbers while the node still agrees with them, else the node's own. */
function placeOf(node: GltfObject, raw: GltfObject): Pick<TwinPiece, 'position' | 'yaw' | 'scale'> {
  const at = nodePlace(node);
  const [, qy, , qw] = at.rotation;
  const turned = 2 * Math.atan2(qy, qw);
  const noted = numbers(raw.position, 3, at.position);
  const yaw = numbers([raw.yaw], 1, [turned])[0]!;
  const sameTurn = Math.abs(Math.sin((yaw - turned) / 2)) <= UNMOVED;
  const scale = numbers(raw.scale, 3, [1, 1, 1]);
  const { minScale, maxScale } = ROOM_STRUCTURE_LIMITS;
  return {
    position: [...(near(at.position, noted) ? noted : at.position)] as TwinPiece['position'],
    yaw: sameTurn ? yaw : turned,
    // A piece's node is never stretched by us, so any stretch on it was added since.
    scale: (near(at.scale, [1, 1, 1]) ? scale : scale.map((side, axis) => side * at.scale[axis]!)).map((side) => clamp(Math.abs(side), minScale, maxScale)) as TwinPiece['scale'],
  };
}

function pieceFrom(node: GltfObject, raw: GltfObject, parentId: string | undefined, models: ReadonlySet<string>): TwinPiece | null {
  const id = roomStructureId(raw.id);
  const kind = ROOM_FURNITURE_KINDS.find((known): known is RoomFurnitureKind => known === raw.kind);
  if (!id || !kind) return null;
  const name = text(raw.name);
  const color = typeof raw.color === 'string' && /^#[0-9a-f]{6}$/i.test(raw.color) ? raw.color : undefined;
  const imageUrl = roomSafeUrl(raw.imageUrl);
  const levelId = parentId === undefined ? roomStructureId(raw.levelId) : undefined;
  const layerId = roomStructureId(raw.layerId);
  const modelId = roomStructureId(raw.modelId);
  const binding = roomPieceBindingFrom(raw.binding);
  const mesh = typeof raw.mesh === 'string' && models.has(raw.mesh) ? raw.mesh : undefined;
  return {
    id, kind, ...placeOf(node, raw),
    ...(name ? { name } : {}), ...(color ? { color } : {}), ...(imageUrl ? { imageUrl } : {}), ...(levelId ? { levelId } : {}),
    ...(layerId ? { layerId } : {}), ...(parentId ? { parentId } : {}), ...(modelId ? { modelId } : {}), ...(binding ? { binding } : {}),
    ...(mesh ? { mesh } : {}), ...fieldsFrom(raw.fields), ...classifiedFrom(raw.classified, TWIN_PIECE_PRIVATE),
  };
}

/** Takes pieces, or their models, by id while there is room: as many of the office as it may have, and of what stands around it as a World may. Neither takes the other's room. */
function roomForEach(): (id: string) => boolean {
  const left = { office: MAX_FURNITURE as number, around: TWIN_WORLD_MAX.around as number };
  return (id) => {
    const whose = isAroundOffice(id) ? 'around' : 'office';
    left[whose] -= 1;
    return left[whose] >= 0;
  };
}

/** Every node of ours in the scene in the order of the file, each with the piece it stands in. */
function ourNodes(source: GltfSource): { node: GltfObject; raw: GltfObject; parentId: string | undefined }[] {
  const { nodes } = source;
  const found: { node: GltfObject; raw: GltfObject; parentId: string | undefined }[] = [];
  const pending = [...sceneRoots(source.document)].reverse().map((index) => ({ index, parentId: undefined as string | undefined }));
  for (let next = pending.pop(); next; next = pending.pop()) {
    const node = nodes[next.index]!;
    const raw = twinExtrasOf(node);
    if (raw) found.push({ node, raw, parentId: next.parentId });
    const own = raw && isObject(raw.piece) ? roomStructureId(raw.piece.id) : undefined;
    for (const child of [...nodeChildren(node)].reverse()) pending.push({ index: child, parentId: own ?? next.parentId });
  }
  return found;
}

/**
 * The embedded models the scene names, each read from the first piece that shows it. A model shown inside another one's node is its
 * own, so no node is read into two models, and together they hold no more than one file may. There is no use for more of them than
 * there may be pieces.
 */
function* modelsFrom(source: GltfSource, listed: unknown, ours: ReturnType<typeof ourNodes>, warn: (warning: ModelWarning) => void): Steps<TwinModel[]> {
  const bodies = new Map<unknown, GltfObject>();
  for (const { node, raw } of ours) if (raw.model !== undefined && !bodies.has(raw.model)) bodies.set(raw.model, node);
  const options = { spend: readingBudget(), skip: (node: GltfObject) => twinExtrasOf(node)?.model !== undefined };
  const models = new Map<string, TwinModel>(), takes = roomForEach();
  for (const entry of (Array.isArray(listed) ? listed as unknown[] : []).filter(isObject)) {
    const id = roomStructureId(entry.id);
    const body = bodies.get(id);
    if (!id || !body || models.has(id) || !takes(id)) continue;
    const size = [...numbers(entry.size, 3, [1, 1, 1])] as TwinModel['size'];
    const parts = yield* readModelParts(source, nodeChildren(body), warn, options);
    models.set(id, { id, name: text(entry.name) ?? '', size, ...parts });
  }
  return [...models.values()];
}

/** The ground, read by the rules a stored room is read by. */
function roomFrom(raw: unknown): Pick<TwinDocument, 'room'> {
  if (!isObject(raw)) return {};
  const { layout, floor, wall, sky } = canvasRoomDesignFrom({ ...raw, furniture: [] });
  return { room: { layout, floor, wall, ...(sky ? { sky } : {}) } };
}

interface ReadTwin {
  twin: TwinDocument | null;
  warnings: ModelWarning[];
}

/** The twin in a checked document, or null when the file is not one of ours. In steps, for a page that stays alive meanwhile. */
export function* readTwinSteps(source: GltfSource): Steps<ReadTwin> {
  const scene = twinSceneIn(source.document);
  if (!scene?.readable) return { twin: null, warnings: scene ? ['newer-twin'] : [] };
  const { raw } = scene;

  const warnings = new Set<ModelWarning>();
  const ours = ourNodes(source);
  const models = yield* modelsFrom(source, raw.models, ours, (warning) => { warnings.add(warning); });
  const modelIds = new Set(models.map((model) => model.id));
  const pieces = new Map<string, { piece: TwinPiece; order: number }>(), takes = roomForEach();
  for (const { node, raw: own, parentId } of ours) {
    const piece = isObject(own.piece) ? pieceFrom(node, own.piece, parentId, modelIds) : null;
    // A copy made in another tool repeats its id: the first one keeps it.
    if (piece && !pieces.has(piece.id) && takes(piece.id)) pieces.set(piece.id, { piece, order: typeof own.order === 'number' ? own.order : Infinity });
  }
  const levels = withClassifiedNames(movedLevels(roomLevelsFrom(raw.levels), ours), raw.levels);
  const layers = withClassifiedNames(roomLayersFrom(raw.layers), raw.layers);
  const { world, warning } = readTwinWorld(raw.world);
  if (warning) warnings.add(warning);
  const ordered = [...pieces.values()].sort((a, b) => (a.order === b.order ? 0 : a.order - b.order)).map(({ piece }) => withinReach(piece));
  return {
    warnings: [...warnings],
    twin: {
      name: text(raw.name) ?? '', ...roomFrom(raw.room), levels, layers, models,
      pieces: withSoundRoomStructure(ordered, levels, layers), ...(world ? { world } : {}), ...fieldsFrom(raw.fields), ...classifiedFrom(raw.classified, ['name']),
    },
  };
}

/** The levels at the heights their nodes stand at now. */
function movedLevels(levels: ReturnType<typeof roomLevelsFrom>, ours: ReturnType<typeof ourNodes>): ReturnType<typeof roomLevelsFrom> {
  // The last entry of a map wins, and of a level that was copied the first one counts.
  const heights = new Map(ours.filter(({ raw }) => raw.level !== undefined).map(({ node, raw }) => [raw.level, nodePlace(node).position[1]] as const).reverse());
  return roomLevelsFrom(levels.map((level) => {
    const height = heights.get(level.id);
    return height === undefined || Math.abs(height - level.elevation) <= UNMOVED ? level : { ...level, elevation: height };
  }));
}

/** No piece further from where it is measured from than a room design may hold. */
function withinReach(piece: TwinPiece): TwinPiece {
  const [x, y, z] = piece.position;
  const far = ROOM_NESTED_REACH;
  return { ...piece, position: [clamp(x, -far, far), clamp(y, -far, far), clamp(z, -far, far)] };
}
