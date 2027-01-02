/**
 * The stage's GENERIC contract: what a camera (a `Placement`) tells the one stage to draw, pick and label. The knowledge
 * graph view builds these (its `MarkSet`, `MarkPaint` and tones stay with it); the camera rig, the label pass and the pick
 * grid in this package read only these. Every type is structured-clone safe (strings, numbers, typed arrays, plain
 * objects) because the placements are built by worker tasks. Worker-safe: types and constants only.
 */

export type Vec3 = readonly [number, number, number];

/** Per-slot paint bits (`MarkPaint.flags`, `LinkBatch.flags`). */
export const FLAG = {
    DIM: 1, SHELL: 2, DOC: 4, INTERCHANGE: 8, OUTLINE: 16, PULSE: 32, SELECTABLE: 64,
    /** Outside the current drill level (a neighbour): drawn at 0.62 opacity. */
    GHOST: 128,
    /** The "untested" question is on and this mark has no test: a dashed red cage round it. */
    CAGE: 256,
} as const;

/** Every link family the stage draws; the renderer preallocates one mesh per family when it mounts. */
export const LINK_FAMILIES = ['route', 'edge', 'describes', 'wall', 'arrow'] as const;
export type LinkFamily = typeof LINK_FAMILIES[number];
/** The raised flat bars between shapes (3D boxes, world-unit width): drawn by `links/HallLayer`, not the line shader. */
export const HALL_FAMILY = 'hall' as const;
export type LinkFamilyOrHall = LinkFamily | typeof HALL_FAMILY;

/** Where a call is written (structurally the knowledge engine's `CallSite`): root-relative path, 1-based line and column, and the call's order in its caller. */
export interface StageCallSite {
    path: string;
    line: number;
    column: number;
    order: number;
}

export interface LinkBatch {
    family: LinkFamilyOrHall;
    /** xyz per point; a NaN triple breaks the polyline. Corners are pre-rounded by the worker. */
    points: Float32Array;
    /** Running length along the polyline at each point (continuous dashes). */
    runLength: Float32Array;
    /** Per segment (between two consecutive non-break points). */
    tone: Uint8Array;
    width: Float32Array;
    dash: Uint8Array;
    flags: Uint8Array;
    /** Per segment: the polyline it belongs to (a hop). Paint order: a later polyline's casing covers an earlier one's core, as SVG does. */
    group: Uint32Array;
    casing?: { tone: number; extra: number };
    widthUnit: 'world' | 'px';
    slot?: Uint32Array;
    aggregate?: Uint32Array;
    /** Per polyline (indexed by `group`): the line it draws (`Line.id`), so a route pick selects that line. */
    lineIds?: string[];
    /**
     * Per polyline (indexed by `group`): the call site a Sequence message draws, so picking a message can reveal that
     * line (PRD 43 B1a rule 10); null for a message without one (a system-band hop, a call the extractor recorded without a site).
     */
    callSites?: (StageCallSite | null)[];
}

/**
 * `room`: a level's FLOOR PLATE, a lit slab — `min[1]` its underside, `max[1]` its top face, `tone` its body, `edge` the tone of
 * its outlined edges (the lit accent, or the warn tone when the room is risky). The other kinds are flat backdrop quads.
 */
export interface PlaneSpec {
    kind: 'band' | 'partition' | 'lifeline' | 'room' | 'disc'; min: Vec3; max: Vec3; tone: number; edge?: number; wireframe?: boolean;
    /** A `room` box's tint (who changed a storey, a finding, the blueprint state): `tone` mixed in by `strength`, pulsing or still. */
    tint?: PlaneTint;
    /** A `room` box's opacity, 0..1 (a floor that is not the selected one, .12). Absent = 1. */
    dim?: number;
}

export interface PlaneTint { tone: number; strength: number; pulse: boolean }

export interface LabelRun {
    slot: number; text: string; offsetPx: [number, number];
    font: 'mono'; size: number; weight: 400 | 500 | 700; anchor: 'start' | 'middle' | 'end';
    tone: number; halo: { tone: number; px: number };
    note?: { text: string; tone: number };
    priority: number;
    scale: 'world' | 'screen';
    /** Draw at native screen resolution rather than by scaling a texture on the stage. */
    screenText?: boolean;
    /** A world-unit offset added before `offsetPx` (a `screen` run beside its mark: the mark's radius, then a px gap). */
    offsetWorld?: [number, number];
    /**
     * The settled zoom (CSS px per world unit) this run is chosen for, `[min, max)` (B4 detail by zoom): a placement
     * that picks collision-free captions per zoom band (`CAPTION_ZOOM_BANDS`) emits one run per band span. Absent = every zoom.
     */
    zoomPx?: [number, number];
    /**
     * The mark size (CSS px across) this run needs before it shows, in place of the label LOD's step for its priority.
     * 0 = the placement chose the run by room (`zoomPx`), whatever its mark's size: the Mind map's dots are far smaller
     * than their names on a big tree, so a mark-size gate dropped every name. Absent = the LOD decides.
     */
    minMarkPx?: number;
    /**
     * Drawn as a DOM CHIP (a bordered panel label projected above its shape, `labels/ChipLayer`) instead of SDF text lying on
     * the ground: the perspective Map's names. `risky` gives it the warn border.
     */
    chip?: { risky: boolean; title?: string | undefined };
}

/**
 * Localized UI-font text the DOM caption layer draws (B3 Labels): band titles, the wall label, the describes label,
 * terminus names, plane captions. `text` is already localized (a catalog string from `SpecInput.strings`, or data such
 * as a layer name) — the stage never supplies words of its own.
 */
export interface Caption {
    text: string; position: Vec3; anchor: 'start' | 'middle' | 'end'; tone: number;
    role?: 'band' | 'wall' | 'describes' | 'terminus' | 'plane' | 'step';
    /** A label at its actual 3D point, projected at native screen resolution each frame. */
    project?: boolean;
    /** `mono` for a name the SDF font cannot draw (a glyph outside its range): the DOM gives it the i18n glyph fallback. */
    font?: 'ui' | 'mono';
    /**
     * A screen offset in CSS px from `position`, applied after the layer's inverse transform (so it stays the same px at
     * every zoom): text that keeps a fixed px gap from a world corner, as the Graph's band titles do. Absent = none.
     */
    offsetPx?: [number, number];
}

export interface A11yItem { slot: number; label: string; pressed?: boolean; current?: boolean }

export interface CameraRig {
    projection: 'orthographic' | 'perspective';
    frame: 'fill' | 'document';
    home: { position: Vec3; target: Vec3; up: Vec3 };
    depth: { tilt: [min: number, max: number]; orbit: boolean };
    /**
     * The free-orbit pose of a perspective camera (the 3D placement, PRD 43 B2): the camera looks at `home.target` from
     * `distance` world units away, turned `yaw` degrees about world +y (0 = from +z) and raised `pitch` degrees above the
     * ground plane; `fov` is the vertical field of view in degrees. Its marks are always in depth (the stage holds
     * `uDepth` at 1 while a placement carries a `view`). Absent = the orthographic ground rig (tilt within `depth.tilt`).
     */
    view?: OrbitView;
}

export interface OrbitView {
    yaw: number; pitch: number; distance: number; fov: number;
    /**
     * Fit-to-content: the radius of the sphere that must stay in frame. The rig then derives `distance` from the stage's OWN
     * aspect (the narrower of the vertical and horizontal half-angles), and again on every resize while the view is unmoved.
     */
    radius?: number;
    /** Minimum horizontal scene span to keep on screen at the current viewport aspect. */
    frameWidth?: { span: number; above: number };
    /** The extrude multiplier Flat collapses heights to (the design's 0.03); absent = heights stay full in Flat. */
    flatDepth?: number;
}

/** One district or building of the code city on the ground. `key` is the mark a building is pressed by; `district` the one it is in. */
export interface CityGround {
    kind: 'district' | 'building';
    id: string;
    name: string;
    key?: string;
    district?: string;
    x: number; z: number; w: number; d: number;
}

/** All a camera supplies (rule 4): a position, scale and extrude for EVERY slot (hidden = scale 0 at its anchor). */
export interface Placement {
    /** Floors offered by the active building's elevator. Layer ids stay stable as files change. */
    worldEntries?: Readonly<Record<number, number>>;
    /** Where an agent working on each file stands (the building or room door). */
    agentDoors?: Readonly<Record<number, Vec3>>;
    /** The ground each district and building of the code city stands on, in the design's units (x and z are its middle). */
    cityGround?: CityGround[];
    worldFloors?: { buildingId: string; floors: { layerId: string; label: string; number: number; selected: boolean; files?: readonly string[] }[] };
    generation: number;
    cacheKey: string;
    anchor: 'station' | 'folder';
    position: Float32Array;
    scale: Float32Array;
    extrude: Float32Array;
    links: LinkBatch[];
    planes: PlaneSpec[];
    labels: LabelRun[];
    captions: Caption[];
    a11y: A11yItem[];
    caption: { shown: number; total: number; capped: boolean; edges?: { shown: number; total: number; capped: boolean } };
    /** Marks that are not part of this view (the HUD's "+N not in this view"). Absent = what the caption leaves out (`total - shown`). */
    notInView?: number;
    bounds: { min: Vec3; max: Vec3 };
    rig: CameraRig;
    /**
     * The least a shown mark is drawn across, CSS px, whatever the zoom (`markSize.ts`; the shader's `uMinMarkPx`).
     * The Mind map sets it (the SVG mind map's 3px least dot radius): fitted into one viewport band, a big tree's dots are
     * otherwise under a pixel or two. Absent = 0, a mark is its world size.
     */
    minMarkPx?: number;
    /**
     * Slots this placement brings that the MarkSet does not hold (a drilled level's loaded symbols, B7 drill enter),
     * numbered from `base` (= the MarkSet's slot count) in order; `position` / `scale` / `extrude` cover them too.
     */
    append?: SlotAppend;
    /** Per slot, 1 = a ghost (outside the level on show: a drill's neighbour); the mark layer ORs `FLAG.GHOST` into its paint. Absent = none. */
    ghost?: Uint8Array;
    /**
     * The slots' heights (`position` y) collapse with the depth like their extrude: a roof miniature stands on its parent's
     * roof, which Flat lowers. Absent = y is a placement coordinate (the mind map's sink, a sequence's planes) and stays put.
     */
    liftWithDepth?: boolean;
    /**
     * Per slot, the footprint's depth ÷ width (default 1 = square): the level scene's rectangular shapes. The renderer scales
     * the instance's local z by it (tweened A → B like `extrude`). Absent = every slot is square.
     */
    aspect?: Float32Array;
    /** What the level scene drew (the Map and 3D cameras): the diagnostics read it, the stage ignores it. Plain JSON. */
    level?: LevelDescriptor;
}

/** What one level of the Map / 3D scene shows: its children, their shapes and what the level leaves off the map. */
export interface LevelDescriptor {
    /** The code's own levels, and `inside`: any other thing a person went into, whose parts its registered source supplies. */
    level: 'world' | 'system' | 'app' | 'package' | 'layer' | 'class' | 'function' | 'inside';
    ref: string | null;
    name: string;
    children: { slot: number; key: string; folder?: string; name: string; kind: string; form: string; w: number; d: number; h: number; files: number; minis: number }[];
    total: number;
    notOnMap: { stations: number; files: number; examples: string[] };
}

/** Slots appended after the MarkSet (B1a rule 1: a drill APPENDS into the preallocated headroom). Same fields as the MarkSet's, per appended slot. */
export interface SlotAppend {
    base: number;
    keys: string[];
    type: Uint8Array;
    slotKind: Uint8Array;
    parentStation: Int32Array;
    parentFolder: Int32Array;
    label: string[];
    tooltip: string[];
    importance: Float32Array;
}
