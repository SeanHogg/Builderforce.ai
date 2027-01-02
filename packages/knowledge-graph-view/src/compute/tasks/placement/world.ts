import { explodeWorldBuilding, interiorCameraTarget, WORLD_CAMERA, WORLD_COMPACT_BREAKPOINT, WORLD_GEOMETRY, worldElevatorFloors, worldPlacement,
    type DesignToken, type StoreyTint, type WorldBox } from '@builderforce/agent-world/placement';
import type { KnowledgeGraph } from '@seanhogg/builderforce-memory/knowledge';
import { MARK_TYPE_ORDER } from '../../../shapes';
import { TYPE_FORM } from '../../../stage/marks/forms';
import { toneIndex, WORLD_TONE_ORDER, worldToneIndex, type PlaneTone } from '../../../stage/tones';
import type { Placement, Vec3 } from '../../../stage/types';
import { KG_TOKENS, WORLD_TOKENS, type ThemeTone } from '../../../scene/themeTokens';
import { fileNodesOf } from '../../../surface/outlineGraph';
import { groupWorldStations } from '../../../surface/transit/worldBuilding';
import { parseWorldLayerRef } from '../../../surface/transit/worldFloor';
import type { StageModel } from '../stageModel';
import { anchorHidden, draftFor, hide, show } from './anchor';
import { chipLabel } from './chipLabel';
import { placeLevel } from './level';
import { OUTLINE_SPAN, U } from './levelGeometry';
import { polylineBatch, type WorldPath } from './links';
import { cityThingId, placementKeyOf, drillFrameOf, type PlacementReq } from './request';
import { symbolSlots } from './symbolSlots';
import { CITY_QUARTERS, DISTRICT_GRID } from './cityPlan';
import { graphWorld } from './worldModel';

/** Design tokens the layout names that the stage reads under another tone (its own token is not a palette slot). */
const TONE_ALIASES: Readonly<Partial<Record<DesignToken, ThemeTone>>> = {
    '--stage-border': 'border', '--bf-danger': 'errorText',
};
/** Each tone by the CSS variable it reads first, so a layout token resolves to its stage tone by name. */
const byToken = <T extends string>(table: Readonly<Record<T, readonly [string, string]>>): Map<string, T> => {
    const map = new Map<string, T>();
    for (const [tone, [token]] of Object.entries(table) as [T, readonly [string, string]][]) if (!map.has(token)) map.set(token, tone);
    return map;
};
const MARK_BY_TOKEN = byToken<ThemeTone>(KG_TOKENS);
const WORLD_BY_TOKEN = new Map<string, PlaneTone>(WORLD_TONE_ORDER.map((tone) => [WORLD_TOKENS[tone][0], tone]));

/**
 * A layout token as a plane tone: a mark-palette tone by name (`--stage-envelope`), else a World tone by name
 * (`--stage-site-3`: a site's roof, `--stage-agent-2`: an editor; `worldToneIndex`), else an alias. Unknown paints as a room.
 */
export function worldPlaneTone(token: DesignToken): number {
    const mark = MARK_BY_TOKEN.get(token);
    if (mark) return toneIndex(mark);
    const world = WORLD_BY_TOKEN.get(token);
    if (world) return worldToneIndex(world);
    return toneIndex(TONE_ALIASES[token] ?? 'room');
}

interface BoxStyle { wireframe?: boolean; dim?: number; edge?: DesignToken; tint?: StoreyTint | undefined }
const radToDeg = 180 / Math.PI;
const unit = ([x, y, z]: Vec3): Vec3 => [x * U, (y - WORLD_GEOMETRY.districtHeight) * U, z * U];

/** The middle of the plaza where nobody moved the HQ. */
const HQ_HOME: readonly [number, number] = [0, 0];

/** A road starts at the plaza's rim, never crossing the room. Empty lots have paths but no project marks. */
function approach(x: number, z: number, width: number, height: number, [hqX, hqZ]: readonly [number, number]): WorldPath {
    const rim = WORLD_GEOMETRY.plazaRadius / (Math.hypot(x - hqX, z - hqZ) || 1);
    return { pts: [unit([hqX + (x - hqX) * rim, height, hqZ + (z - hqZ) * rim]), unit([x, height, z])],
        width: width * U, tone: toneIndex('road'), dash: 0, flags: 0 };
}

/** Only the empty stage supplies approaches to the still unoccupied lots. */
export function emptyLotApproaches([gateX, gateZ]: readonly [number, number], hq: readonly [number, number] = HQ_HOME): WorldPath[] {
    const { side, firstZ, pitch } = DISTRICT_GRID;
    const roads = [approach(gateX, gateZ, 2, 0.05, hq)];
    for (const x of [-side, side]) for (const z of [firstZ, firstZ + pitch]) roads.push(approach(x, z, 2, 0.05, hq));
    return roads;
}

export function placeWorld(g: KnowledgeGraph, model: StageModel, req: PlacementReq, emptyRoads: readonly WorldPath[] = []): Placement {
    const frame = drillFrameOf(req.drill);
    if (frame?.level === 'class' || frame?.level === 'function') return placeLevel(g, model, req);
    const layer = frame?.level === 'layer' ? parseWorldLayerRef(frame.ref) : null;
    const buildingId = frame?.level === 'package' ? frame.ref : layer?.buildingId;
    const survey = graphWorld(g, model, new Set(req.hiddenStations), frame, req.height, req.changes, req.moved);
    const hq = req.moved?.hq ?? HQ_HOME, ground: NonNullable<Placement['cityGround']> = [];
    const city = worldPlacement(survey);
    const groups = groupWorldStations(model.stations);
    const canonicalId = buildingId === undefined ? undefined : groups.byStation.get(buildingId)?.id;
    const open = city.buildings.find(b => b.id === canonicalId);
    const selectedFloor = open?.storeys.find(s => s.layerId === layer?.layerId)?.index;
    const interior = open && explodeWorldBuilding(open, { selectedFloor });
    const extraIds = new Set(interior?.rooms.filter(r => !model.nodeSlot.has(r.id)).map(r => r.id));
    const extra = extraIds.size ? fileNodesOf(g).filter(n => extraIds.has(n.ref)) : [];
    const { marks, nodeSlot, append } = extra.length ? symbolSlots(model, { ...g, nodes: [...g.nodes, ...extra] }, g.nodes.length) : { ...model, append: null };
    const draft = draftFor(marks.keys.length);
    const aspect = new Float32Array(marks.keys.length).fill(1);
    const labels: Placement['labels'] = [], a11y: Placement['a11y'] = [], captions: Placement['captions'] = [], planes: Placement['planes'] = [];
    const entries: Record<number, number> = {};
    const doors: Record<number, Vec3> = {};
    const links: Placement['links'] = [];
    const children: NonNullable<Placement['level']>['children'] = [];
    const depth = req.depth ?? 1;
    let minX = Infinity, maxX = -Infinity, minY = 0, maxY = 0, minZ = Infinity, maxZ = -Infinity;
    const box = (b: WorldBox, style: BoxStyle = {}) => {
        const [x, y, z] = b.center, [w, h, d] = b.size;
        const min = unit([x - w / 2, (y - h / 2) * depth, z - d / 2]);
        const max = unit([x + w / 2, (y + h / 2) * depth, z + d / 2]);
        minX = Math.min(minX, min[0]); maxX = Math.max(maxX, max[0]);
        minY = Math.min(minY, min[1]); maxY = Math.max(maxY, max[1]);
        minZ = Math.min(minZ, min[2]); maxZ = Math.max(maxZ, max[2]);
        planes.push({ kind: 'room', min, max, tone: worldPlaneTone(b.tone),
            ...(style.wireframe ? { wireframe: true } : {}),
            ...(style.edge ? { edge: worldPlaneTone(style.edge) } : {}),
            ...(style.tint ? { tint: { tone: worldPlaneTone(style.tint.tone), strength: style.tint.strength, pulse: style.tint.pulse } } : {}),
            ...(style.dim !== undefined && style.dim < 1 ? { dim: style.dim } : {}) });
    };
    const pick = (slot: number | undefined, name: string, at: Vec3, width: number, length: number, files: number,
        kind: string, folder?: string) => {
        if (slot === undefined) return;
        const [x, y, z] = unit([at[0], at[1] * depth, at[2]]);
        show(draft, slot, x, y + 0.015 * U * depth, z, width * U / OUTLINE_SPAN, 0.055 * U * depth);
        aspect[slot] = length / width;
        labels.push(chipLabel(slot, name, 0, marks.importance[slot] ?? 0, false, marks.tooltip[slot]));
        a11y.push({ slot, label: marks.tooltip[slot] || name });
        const type = MARK_TYPE_ORDER[marks.type[slot]!] ?? 'source';
        children.push({ slot, key: marks.keys[slot]!, ...(folder !== undefined ? { folder } : {}), name, kind, form: TYPE_FORM[type],
            w: width, d: length, h: y / U, files, minis: 0 });
    };
    // Non-primary stations enter through their shared building's door.
    const foldStations = (building: (typeof city.buildings)[number]) => {
        const buildingSlot = model.stationSlot.get(building.id);
        if (buildingSlot === undefined) return;
        for (const station of groups.byStation.get(building.id)?.stations ?? []) {
            if (station.id === building.id) continue;
            const slot = model.stationSlot.get(station.id);
            if (slot === undefined) continue;
            entries[slot] = buildingSlot;
            hide(draft, slot, ...unit(building.door));
        }
    };
    if (open && interior) {
        for (const floor of interior.floors) {
            // A floor other than the selected one dims (mockup .12) rather than collapsing to a wireframe.
            const context = floor.opacity < 1;
            const dim = floor.opacity;
            box(floor.plate, { dim }); box(floor.glass, { wireframe: true, dim });
            captions.push({ text: floor.label, position: unit(floor.labelAt), anchor: 'start', tone: toneIndex('text'), project: true });
            for (const room of floor.rooms) {
                box(room.room, { dim: room.opacity }); box(room.door, { dim: room.opacity }); box(room.cap, { dim: room.opacity });
                const roomSlot = nodeSlot.get(room.id);
                if (roomSlot !== undefined) doors[roomSlot] = unit(room.agentAnchor);
                if (context) {
                    if (roomSlot !== undefined) hide(draft, roomSlot, ...unit(room.agentAnchor));
                    continue;
                }
                pick(nodeSlot.get(room.id), room.label, [room.cap.center[0], room.cap.center[1] + room.cap.size[1] / 2, room.cap.center[2]], room.cap.size[0], room.cap.size[2], 1, 'file');
            }
        }
    } else if (buildingId === undefined && frame?.level !== 'layer') {
        const dirs = new Map(marks.keys.flatMap((key, i) => key.startsWith('dir:') ? [[key.slice(4), i] as const] : []));
        {
            const r = WORLD_GEOMETRY.plazaRadius;
            minX = (hq[0] - r) * U; maxX = (hq[0] + r) * U; minZ = (hq[1] - r) * U; maxZ = (hq[1] + r) * U;
            planes.push({ kind: 'disc', min: unit([hq[0] - r, 0.1, hq[1] - r]), max: unit([hq[0] + r, 0.1, hq[1] + r]), tone: toneIndex('plaza') });
        }
        for (const district of city.districts) {
            box(district.plate);
            const { center: [x, , z], size: [w, , d] } = district.plate;
            ground.push({ id: cityThingId('district', g.scope.rootId, district.id), name: district.label, x, z, w, d });
            const slot = dirs.get(district.id);
            if (slot !== undefined && !frame && district.id) pick(slot, district.label, district.labelAt, 1, 1, district.buildingIds.length, 'system', district.id);
            else captions.push({ text: district.label, position: unit(district.labelAt), anchor: 'middle', tone: toneIndex('text'), project: true });
        }
        for (const building of city.buildings) {
            for (const storey of building.storeys) {
                box(storey.body, { edge: storey.outline, tint: storey.tint }); box(storey.seam);
                for (const room of storey.rooms) {
                    const slot = nodeSlot.get(room.id);
                    if (slot !== undefined) {
                        // A folded room grows from its entrance when the building opens.
                        hide(draft, slot, ...unit(building.door));
                    }
                }
            }
            box(building.cap);
            const [x, y, z] = building.cap.center;
            foldStations(building);
            const mark = model.stationSlot.get(building.id);
            ground.push({ id: cityThingId('building', g.scope.rootId, building.id), name: building.label, x, z, w: building.footprint, d: building.footprint,
                district: cityThingId('district', g.scope.rootId, building.districtId),
                ...(mark === undefined ? {} : { key: marks.keys[mark]! }) });
            pick(model.stationSlot.get(building.id), building.caption.text, [x, y + building.cap.size[1] / 2, z], building.footprint,
                building.footprint, building.storeys.reduce((sum, floor) => sum + floor.rooms.length, 0), 'component');
        }
        links.push(polylineBatch('hall', city.districts.length
            // A district in the north quarter has no road: it would cross everything in the yard before it.
            ? city.districts.filter(({ plate }) => plate.center[2] >= CITY_QUARTERS.west.y).map(({ road }) => approach(road.center[0] * 2, road.center[2] * 2, road.width, road.height, hq))
            : emptyRoads, 'world'));
    }
    if (!Number.isFinite(minX)) minX = maxX = minZ = maxZ = 0;
    const target = open && interior ? interiorCameraTarget(open.position[0], open.position[2], interior.floors.length, selectedFloor ?? null)
        : { target: city.camera.target, distance: city.camera.distance };

    const fitRadius = Math.max(U, Math.hypot(maxX - minX, maxY - minY, maxZ - minZ) / 2);
    const singleCity = city.districts.length <= 4 && maxZ - minZ < 64 * U && city.buildings.length > 0;
    // A world with no buildings has nothing to centre on: it opens on the design's own target (M:1957).
    const center: Vec3 = !open && city.buildings.length > 0 && (!singleCity || city.districts.length < 3) ? [(minX + maxX) / 2, (minY + maxY) / 2, (minZ + maxZ) / 2] : unit(target.target);
    anchorHidden(marks, draft, 'station', center);
    const floors = open && worldElevatorFloors(open, { selectedFloor });
    const horizontalSpan = Math.abs((maxX - minX) * Math.cos(city.camera.theta)) + Math.abs((maxZ - minZ) * Math.sin(city.camera.theta));
    const framing = city.buildings.length > 0 && !singleCity && !open ? { radius: fitRadius } : { frameWidth: { span: horizontalSpan, above: WORLD_COMPACT_BREAKPOINT } };
    return {
        generation: marks.generation, cacheKey: placementKeyOf(marks, req), anchor: 'station',
        position: draft.position, scale: draft.scale, extrude: draft.extrude, labels, a11y, planes, captions, links, ...(aspect.some(ratio => ratio !== 1) ? { aspect } : {}), liftWithDepth: true,
        bounds: { min: [minX, minY, minZ], max: [maxX, maxY, maxZ] },
        caption: { shown: children.length, total: children.length, capped: false },
        rig: { projection: 'perspective', frame: 'fill', home: { position: unit(city.camera.position), target: center, up: [0, 1, 0] },
            depth: { orbit: true, tilt: [5, 89] }, view: { yaw: city.camera.theta * radToDeg, pitch: 90 - (open ? WORLD_CAMERA.interiorPhi : city.camera.phi) * radToDeg,
                fov: city.camera.fov, distance: target.distance * U, flatDepth: 0.07,
                ...framing } },
        ...(append ? { append } : {}), ...(Object.keys(entries).length ? { worldEntries: entries } : {}),
        ...(Object.keys(doors).length ? { agentDoors: doors } : {}),
        ...(ground.length ? { cityGround: ground } : {}),
        ...(floors && open ? { worldFloors: { buildingId: open.id, floors: floors.map(({ layerId, label, number, selected, files }) => ({ layerId, label, number, selected, files })) } } : {}),
        level: { level: frame?.level ?? 'world', ref: frame?.ref ?? null, name: open?.label ?? frame?.ref ?? model.strings.root ?? '',
            children, total: children.length, notOnMap: { stations: 0, files: 0, examples: [] } },
    };
}
