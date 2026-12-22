/**
 * The stage's contract (PRD 43 B1a): the marks are built ONCE per graph (`MarkSet`), painted by lens and overlay
 * (`MarkPaint`), and laid out by a camera (`Placement`). A camera is only a placement: switching camera swaps the
 * placement buffers and tweens; it never rebuilds the marks, re-uploads the paint or creates a mesh.
 *
 * Every type here is structured-clone safe (strings, numbers, typed arrays, plain objects), because all three are
 * built by worker tasks (`compute/tasks/markSet.ts`, `markPaint.ts`, `placement/`). Worker-safe: types only.
 *
 * The GENERIC half of the contract (a `Placement` and what it carries) lives in `@builderforce/stage3d/kit`, where the
 * ONE camera rig, label pass and pick grid read it; it is re-exported here so the view's own modules keep one import.
 */

export {
    FLAG, HALL_FAMILY, LINK_FAMILIES,
    type A11yItem, type Caption, type CameraRig, type LabelRun, type LevelDescriptor, type LinkBatch, type LinkFamily,
    type LinkFamilyOrHall, type OrbitView, type Placement, type PlaneSpec, type SlotAppend, type StageCallSite, type Vec3,
} from '@builderforce/stage3d/kit';

/** What a slot stands for: a graph node, a station aggregate (`st:`) or a mind-map folder (`dir:`). */
export const SLOT_NODE = 0;
export const SLOT_STATION = 1;
export const SLOT_FOLDER = 2;
/** A deployable unit (an `entity` node typed `deployable-unit`): a node of the graph the System camera rows by system. */
export const SLOT_UNIT = 3;
export type SlotKind = typeof SLOT_NODE | typeof SLOT_STATION | typeof SLOT_FOLDER | typeof SLOT_UNIT;

/** Built once per GRAPH (rule 1). `type` indexes `MARK_TYPE_ORDER` (`shapes.ts`); one batch per type present. */
export interface MarkSet {
    generation: number;
    digest: string;
    keys: string[];
    slotKind: Uint8Array;
    type: Uint8Array;
    /** Slot of the station a slot belongs to; -1 for none (a station itself, a folder, an unplaced node). */
    parentStation: Int32Array;
    /** Slot of the folder a slot sits in; -1 for none (the root folder, a node with no path). */
    parentFolder: Int32Array;
    label: string[];
    tooltip: string[];
    /**
     * Per slot, the importance picking breaks distance ties with — the SAME reading `hitTest.nearestHit`'s callers use (a
     * node's `importanceOf`, a station's `use`; a folder 0) — so a pick ties the same way before and after any later data.
     */
    importance: Float32Array;
    batches: { type: number; slots: Uint32Array }[];
    /** Slots the stage preallocates (the slot count plus drill headroom; see `stage/slots.ts` `capacityFor`). */
    capacity: number;
}

/** Tone indices are into `TONE_ORDER` (`stage/tones.ts`); the renderer turns them into colours with one palette uniform. */
export interface MarkPaint {
    generation: number;
    tone: Uint8Array;
    tone2: Uint8Array;
    fill: Float32Array;
    /** One word per slot (`FLAG` bits): wider than a byte since CAGE is 256. */
    flags: Uint16Array;
}

/**
 * Dash pattern ids (`LinkBatch.dash`): 0 solid, then the transit map's patterns (on, off) in the batch's width unit —
 * world units for a `world` family, CSS px for a `px` one (B3): 9/7 an untested hop, 3/5 a cycle, 2/5 a describes link,
 * 5/4 a layer wall (drawn 2.5 px wide, `LINK_FAMILY_STYLE.wall`).
 */
export const DASH_PATTERNS: ReadonlyArray<readonly [number, number]> = [[0, 0], [9, 7], [3, 5], [2, 5], [5, 4]];
export const DASH_SOLID = 0;
export const DASH_UNTESTED = 1;
export const DASH_CYCLE = 2;
export const DASH_DESCRIBES = 3;
export const DASH_WALL = 4;

/** The cameras that have a placement today (P1a: Map and Graph). A new camera is a row in `placement/index.ts`. */
export type PlacementCamera = 'world' | 'map' | 'graph' | '3d' | 'mind' | 'sequence' | 'flow' | 'system' | 'heat' | 'style' | 'features' | 'data';
