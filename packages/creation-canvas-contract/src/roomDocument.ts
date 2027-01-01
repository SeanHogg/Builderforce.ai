/**
 * THE ROOM DOCUMENT — the shape a `room` object stores: the kinds of furniture, one piece, the whole design, and the two checks a
 * stored reference must pass. `roomDesign.ts` (the edits) explains what a room design is and is not; the structure of a building
 * (levels, layers, nesting) is `roomStructure.ts`.
 */

import { accountUploadPath } from './accountUploadPath.js';
import type { RoomLayer, RoomLevel, RoomPieceBinding } from './roomStructureTypes.js';

export const CANVAS_ROOM_DESIGN_SCHEMA_VERSION = 1;

/**
 * The furniture a room can hold. Each kind picks a mesh (`furnitureShapes.ts`) and a collider in `@builderforce/stage3d`; what it
 * MEANS to the room is declared here in `ROOM_FURNITURE_SPECS` — whether people sit on it, whether things rest on it, whether a
 * walker bumps into it.
 */
export const ROOM_FURNITURE_KINDS = [
  'tableRound', 'tableLong', 'desk', 'counter',
  'chair', 'stool', 'sofa',
  'partition', 'whiteboard', 'screen', 'poster', 'shelf', 'fridge',
  'plant', 'lamp', 'rug',
  // A piece the designer UPLOADED: its own model file.
  'model',
] as const;
export type RoomFurnitureKind = (typeof ROOM_FURNITURE_KINDS)[number];

/** What a design's `layout` reads once it is no longer any preset. */
export const ROOM_LAYOUT_CUSTOM = 'custom';

export interface RoomFurnitureSpec {
  /** Width × height × depth at scale 1, in metres. */
  footprint: [number, number, number];
  /** Where people sit on it, in its own frame (x right, z toward the sitter's
   *  back). Empty for a thing nobody sits on. A seated person faces the kind's
   *  −Z, so a chair turned to face a table is a chair whose −Z points at it. */
  seats: readonly (readonly [number, number])[];
  /** Things — the session diorama, a creation — can rest on top of it. */
  rests: boolean;
  /** Round in plan, so "on it" is a radius test rather than a box test. */
  round?: boolean;
  /** A walker cannot pass through it. A rug is the one thing that is not. */
  solid: boolean;
  /** A wall-mounted piece stands with its back to a wall; drawn thin. */
  wallMounted?: boolean;
  /** Its own colour, when it has a natural one. Absent means the room's
   *  theme palette paints it, so the piece reads in dark and light alike. */
  color?: string;
  /** Its front face can carry a picture (`RoomFurniture.imageUrl`) — a poster, a
   *  screen showing a slide, a whiteboard with a diagram on it. */
  takesImage?: boolean;
  /** It IS an uploaded model (`RoomFurniture.model`), drawn at the model's own size. */
  takesModel?: boolean;
}

export const ROOM_FURNITURE_SPECS: Readonly<Record<RoomFurnitureKind, RoomFurnitureSpec>> = {
  tableRound: { footprint: [2.7, 0.74, 2.7], seats: [], rests: true, round: true, solid: true },
  tableLong: { footprint: [5.2, 0.74, 1.5], seats: [], rests: true, solid: true },
  desk: { footprint: [1.6, 0.74, 0.8], seats: [], rests: true, solid: true },
  counter: { footprint: [2.6, 0.9, 0.7], seats: [], rests: true, solid: true },
  // A seat's spot is just BEHIND the piece (+Z, the sitter's back): the room's
  // bodies are standing figures, and one drawn inside a chair reads as a collision.
  chair: { footprint: [0.55, 0.9, 0.55], seats: [[0, 0.45]], rests: false, solid: false },
  stool: { footprint: [0.4, 0.7, 0.4], seats: [[0, 0.35]], rests: false, solid: false },
  sofa: { footprint: [1.9, 0.8, 0.9], seats: [[-0.5, 0.75], [0.5, 0.75]], rests: false, solid: true },
  partition: { footprint: [1.7, 1.4, 0.06], seats: [], rests: false, solid: true },
  whiteboard: { footprint: [1.8, 1.2, 0.06], seats: [], rests: false, solid: true, wallMounted: true, color: '#f7f9fb', takesImage: true },
  screen: { footprint: [2.4, 1.4, 0.08], seats: [], rests: false, solid: true, wallMounted: true, color: '#1f5fd6', takesImage: true },
  poster: { footprint: [1.0, 1.4, 0.04], seats: [], rests: false, solid: false, wallMounted: true, takesImage: true },
  shelf: { footprint: [1.2, 1.8, 0.35], seats: [], rests: false, solid: true },
  fridge: { footprint: [0.8, 1.8, 0.75], seats: [], rests: false, solid: true, color: '#eef1f4' },
  plant: { footprint: [0.5, 1.3, 0.5], seats: [], rests: false, round: true, solid: true, color: '#3c8d4f' },
  lamp: { footprint: [0.35, 1.6, 0.35], seats: [], rests: false, round: true, solid: false, color: '#f3e7c9' },
  rug: { footprint: [3, 0.02, 2], seats: [], rests: false, solid: false, color: '#6b4c8f' },
  model: { footprint: [1, 1, 1], seats: [], rests: false, solid: true, takesModel: true },
};

/** The model formats an uploaded piece may be. Read by the ONE import engine (`@builderforce/stage3d/models`). */
export const ROOM_MODEL_FORMATS = ['stl', 'obj', 'gltf', 'glb', 'step'] as const;
export type RoomModelFormat = (typeof ROOM_MODEL_FORMATS)[number];

/** An uploaded model, referenced by the URL the upload returned. */
export interface RoomFurnitureModel {
  url: string;
  format: RoomModelFormat;
  /** Its width × height × depth in metres at scale 1, once somebody has measured it. Absent: the kind's footprint stands in. */
  size?: [number, number, number];
}

/** One piece of furniture, standing on the floor. */
export interface RoomFurniture {
  id: string;
  kind: RoomFurnitureKind;
  /**
   * Where its centre stands. `y` is almost always 0 — a piece on the floor. Measured from the piece's level, or, for a nested
   * piece (`parentId`), from its parent in the parent's own turned frame.
   */
  position: [number, number, number];
  /** Radians about Y. Furniture turns; it never tilts. */
  yaw: number;
  /** Multiplier of the kind's footprint, per axis. A parent's scale does not stretch the pieces nested in it. */
  scale: [number, number, number];
  /** Overrides the kind's colour, and the palette's. */
  color?: string;
  /** A picture on its face — only kept for a kind whose spec `takesImage`. */
  imageUrl?: string;
  /** The uploaded model — only kept for a kind whose spec `takesModel`. */
  model?: RoomFurnitureModel;
  /** Schema 3. The level it stands on; absent means the ground. A nested piece is on its parent's level. */
  levelId?: string;
  /** Schema 3. The layer it is shown, hidden or locked with. */
  layerId?: string;
  /** Schema 3. The piece it is nested in. */
  parentId?: string;
  /** Schema 3. The model the piece opens into when a person enters it (the host's id, opaque here). */
  modelId?: string;
  /** Schema 3. Who or what the piece belongs to. */
  binding?: RoomPieceBinding;
}

export interface CanvasRoomDesign {
  schemaVersion: number;
  /** The preset it began from, or `custom`. */
  layout: string;
  floor: {
    /** Along X. */
    width: number;
    /** Along Z. The back wall — the one things hang on — is at −depth/2. */
    depth: number;
    /** Absent means the room's theme palette paints it. */
    color?: string;
  };
  wall: { height: number; color?: string };
  /** The colour outside the windows, above the walls. Absent: theme palette. */
  sky?: string;
  furniture: readonly RoomFurniture[];
  /** Schema 3. The floors of the building, lowest first. Absent: the ground only. */
  levels?: readonly RoomLevel[];
  /** Schema 3. The named sets pieces can be shown, hidden or locked by. */
  layers?: readonly RoomLayer[];
}

/** Width × height × depth of a piece at scale 1 (metres): a measured model's own size, else its kind's footprint. */
export function roomPieceFootprint(item: Pick<RoomFurniture, 'kind'> & { model?: RoomFurnitureModel }): readonly [number, number, number] {
  return item.model?.size ?? ROOM_FURNITURE_SPECS[item.kind].footprint;
}

// ─── Safe references ─────────────────────────────────────────────────────────
// Shared by the defensive reader (`roomDesignRead.ts`) and by the edits (`roomDesign.ts`).

/**
 * Largest URL a piece may reference — the same ceiling `world.ts` puts on a prop's
 * picture, for the same reason: a `data:` blob would make one chair the size of the
 * whole design. Uploads live behind a URL (`uploadCanvasFile`).
 */
const MAX_URL = 2_048;

/** The smallest and largest side a measured model may claim (metres): a grain to a tower. */
const MIN_MODEL_SIDE = 0.001;
const MAX_MODEL_SIDE = 1_000;

/** Whitespace or a control character anywhere in a URL (a URL parser silently deletes tabs and newlines). */
// eslint-disable-next-line no-control-regex
const URL_UNSAFE_CHARS = /[\s\u0000-\u001f\u007f]/;

/**
 * An https URL, or a same-origin path to one of the account's uploads, NORMALISED (`accountUploadPath`: the path as a browser
 * resolves it, so `.\t./`, `%2E%2E` or `\` cannot climb out to `/api/...`), or nothing. A `javascript:` or `data:` URL is not a
 * picture on a wall; it is a payload a stranger's room would hand to a buyer — and so is a same-origin `/api/...` call.
 */
export function roomSafeUrl(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const url = value.trim();
  if (!url || url.length > MAX_URL || URL_UNSAFE_CHARS.test(url)) return undefined;
  if (/^https:\/\//i.test(url)) return url;
  if (!url.startsWith('/')) return undefined;
  return accountUploadPath(url) ?? undefined;
}

/** A measured size (three finite sides inside the limits), or nothing. */
function modelSize(value: unknown): [number, number, number] | undefined {
  if (!Array.isArray(value) || value.length !== 3) return undefined;
  const sides = value.map((side) => (typeof side === 'number' && Number.isFinite(side) ? Math.min(MAX_MODEL_SIDE, Math.max(MIN_MODEL_SIDE, side)) : null));
  return sides.includes(null) ? undefined : sides as [number, number, number];
}

/** An uploaded model reference with a safe URL and a known format, or nothing. */
export function roomFurnitureModel(value: unknown): RoomFurnitureModel | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  const raw = value as Record<string, unknown>;
  const url = roomSafeUrl(raw.url);
  const format = typeof raw.format === 'string' && (ROOM_MODEL_FORMATS as readonly string[]).includes(raw.format)
    ? raw.format as RoomModelFormat
    : undefined;
  const size = modelSize(raw.size);
  return url && format ? { url, format, ...(size ? { size } : {}) } : undefined;
}
