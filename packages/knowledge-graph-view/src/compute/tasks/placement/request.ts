/** The placement task's request (PRD 43 B1a, `TaskTable.placement`) and the viewport bands it is cached by. Types + data only. */

import type { GraphId, ModelInputs } from '../../protocol';
import type { PlacementCamera } from '../../../stage/types';
import type { Bindings } from '../../../surface/overlays';
import type { DrillFrame } from '../../../surface/transit/drillView';
import type { SymbolRecord } from '../../../types';
import { fnv1a32 } from '@builderforce/code/hash';
import { worldThingId } from '@builderforce/creation-canvas-contract';
import type { BuildingHeight } from './buildingHeight';
import type { Diagram } from '../../../surface/diagrams/model';

/** The old Map placement id is accepted by saved views. Both ids select the World camera. */
export const isWorldCamera = (camera: string): camera is 'world' | 'map' => camera === 'world' || camera === 'map';

/**
 * Viewport widths a placement is laid out for: the stage re-places only when the width crosses a band (rule 6), never on
 * a scrollbar wobble. `viewportBand` indexes this.
 */
export const VIEWPORT_BANDS: readonly number[] = [360, 640, 960, 1280, 1600, 1920, 2560];

export function viewportBandOf(width: number): number {
    let band = 0;
    while (band < VIEWPORT_BANDS.length - 1 && VIEWPORT_BANDS[band + 1]! <= width) band++;
    return band;
}

export interface PlacementReq {
    graph: GraphId;
    generation: number;
    camera: PlacementCamera;
    drill: string | null;
    unfolded: string | null;
    pins?: readonly string[];
    pathId: string | null;
    /**
     * Code depth (Sequence): the symbol ref of the method whose calls are drawn — the participants are that method and the
     * symbols it calls, the calls raised bars in call-site order. Absent = the band / line the other fields name.
     */
    method?: string;
    viewportBand: number;
    lod: number;
    /** The Map / 3D level scene's building height (`buildingHeight.ts`). Absent = the complexity heights. Part of the key. */
    height?: BuildingHeight;
    /**
     * 0 = flat; 1 = fully tilted (Map: each station extruded into its tower, rule 7). Omitted = the resting tilt
     * (`RESTING_DEPTH`, `stage3d` `kit/depth.ts`); an explicit 0 still means flat.
     */
    depth?: number;
    /**
     * The overlay's channel bindings, as data: the geometry channels read here — `size` (a station's mark radius and its
     * tower height) and `width` (a route's line width). Absent = every channel off (the neutral size and width).
     */
    channels?: PlacementChannels;
    /**
     * The definitions the host has read so far (`useDrill`'s records): a drilled class / function level places them as
     * appended slots (`Placement.append`). Append-only, so an appended symbol keeps its slot from request to request.
     */
    symbols?: readonly SymbolRecord[];
    /** The stage model's inputs (`protocol.ts` `ModelInputs`), copied in by the codec: any realm builds the same model. */
    model?: ModelInputs;
    hiddenStations?: readonly string[];
    /**
     * The working changes' line counts by file ref (World only): each building's caption sums its files' (`orders +12 −3`).
     * Sorted by ref, so the same set is the same key. Absent = no counts (a host with none, or another camera).
     */
    changes?: readonly WorldFileChange[];
    /** What people moved of this city (World only). Absent = it stands as it is planned. */
    moved?: CityMoves;
    /**
     * The Data camera's schema (`data.ts`): the entities and relations the main thread derived from the schema files
     * (`useDiagramSchema`, the ONE derivation the ERD diagrams share); the worker reads no source. Absent = none read yet.
     */
    schema?: Diagram;
}

type Spot = readonly [x: number, z: number];
/**
 * Where people put parts of the city, design units: the HQ with its plaza, a district and a building by their ids. The entries are
 * sorted by id, so the same moves are the same key.
 */
export interface CityMoves { hq?: Spot; districts: readonly (readonly [id: string, at: Spot])[]; buildings: readonly (readonly [id: string, at: Spot])[] }

/** A district's or a building's id in the workspace's layout: it names its repository too, so two of them never move each other's. */
export const cityThingId = (kind: 'district' | 'building', rootId: string, id: string): string => worldThingId(kind, `${rootId}/${id}`);

/** One file's working change: its graph ref, lines added, lines removed. */
export type WorldFileChange = readonly [ref: string, add: number, del: number];

/** A short, stable digest of a change set (FNV-1a over its entries): part of the World placement's key. */
export function changesKeyOf(changes: readonly WorldFileChange[]): string {
    let h = fnv1a32('');
    for (const [ref, add, del] of changes) h = fnv1a32(`${ref}\u0000${add}\u0000${del}\u0001`, h);
    return `${changes.length}.${h.toString(36)}`;
}

/**
 * A short, stable digest of a diagram's content — every entity's id, label, ref and kind, every field's text and ref, every
 * relation: part of the Data placement's key (and the blueprint sheet's repaint key), so a renamed column re-places.
 */
export function schemaKeyOf(schema: Diagram): string {
    let h = fnv1a32('');
    for (const n of schema.nodes) {
        h = fnv1a32(`${n.id}\u0000${n.label}\u0000${n.ref ?? ''}\u0000${n.kind}\u0000${n.group ?? ''}\u0001`, h);
        for (const m of n.members ?? []) h = fnv1a32(`${m.text}\u0000${m.ref ?? ''}\u0003`, h);
    }
    for (const e of schema.edges) h = fnv1a32(`${e.from}\u0000${e.to}\u0000${e.kind}\u0000${e.label ?? ''}\u0002`, h);
    return `${schema.nodes.length}.${schema.edges.length}.${h.toString(36)}`;
}

/** `drill` names the innermost drill frame as `<level>:<ref>` (a ref may hold ':' itself; the first one splits). */
export const drillKeyOf = (frame: Pick<DrillFrame, 'level' | 'ref'> | null | undefined): string | null => (frame ? `${frame.level}:${frame.ref}` : null);

export function drillFrameOf(key: string | null): Pick<DrillFrame, 'level' | 'ref'> | null {
    if (!key) return null;
    const at = key.indexOf(':');
    const level = key.slice(0, at);
    return at > 0 && (level === 'system' || level === 'app' || level === 'package' || level === 'layer' || level === 'class' || level === 'function') ? { level, ref: key.slice(at + 1) } : null;
}

/** The overlay channels that move geometry (the rest are paint, `markPaint`). */
export type PlacementChannels = Pick<Bindings, 'size' | 'width'>;

export const NO_CHANNELS: PlacementChannels = Object.freeze({ size: 'none', width: 'none' });

/** The full `Bindings` `makeOverlay` reads, with every paint channel off: a placement only reads size and width. */
export const channelBindings = (c: PlacementChannels = NO_CHANNELS): Bindings =>
    ({ colour: 'none', ring: 'none', pulse: 'none', outline: 'none', pins: 'off', size: c.size, width: c.width });

/**
 * The key a placement is cached under (B1a rule 6). `build` names the MarkSet build it was placed for — its generation,
 * which is unique per (graph, changed, localized strings digest) — so the main thread can name a request it has not
 * sent yet (`codecs/stage.ts` keeps answers under it) and a locale change misses. Then everything the layout reads.
 */
export const placementCacheKey = (build: string, r: PlacementReq): string => {
    const c = r.channels ?? NO_CHANNELS;
    return [build, isWorldCamera(r.camera) ? 'world' : r.camera, r.drill ?? '', r.unfolded ?? '', r.pathId ?? '', r.viewportBand, r.lod, r.depth ?? 'rest', c.size, c.width, r.symbols?.length ?? 0, r.method ?? '', ...(r.hiddenStations?.length ? [JSON.stringify(r.hiddenStations)] : []), ...(r.height ? [`h:${r.height}`] : []), ...(r.changes?.length ? [`c:${changesKeyOf(r.changes)}`] : []), ...(r.moved ? [`m:${fnv1a32(JSON.stringify([r.moved.hq ?? null, r.moved.districts, r.moved.buildings])).toString(36)}`] : []), ...(r.schema ? [`s:${schemaKeyOf(r.schema)}`] : [])].join('|');
};

/**
 * The fields of {@link placementCacheKey} a semantic-zoom band step changes (`lod`, and the symbol count a band's lazy
 * load grows): two keys that differ only there are the SAME view at another band, so the rig keeps the person's zoom.
 */
export const ZOOM_STEP_FIELDS: readonly number[] = [6, 10];

/**
 * A placement's key without what people moved of the city, so that one laid out otherwise is still the same view. Inside a building the
 * moves stay in it: its floors stand where the building was put, and the camera goes there with them.
 */
export function viewKeyOf(cacheKey: string): string {
    const level = drillFrameOf(cacheKey.split('|')[2] || null)?.level;
    return level === 'package' || level === 'layer' ? cacheKey : cacheKey.replace(MOVES_FIELD, '');
}
const MOVES_FIELD = /\|m:[0-9a-z]+(?=\||$)/;

/** The key a placement builder stamps on its answer: {@link placementCacheKey} under the MarkSet build it placed. */
export const placementKeyOf = (marks: { generation: number }, r: PlacementReq): string => placementCacheKey(String(marks.generation), r);
