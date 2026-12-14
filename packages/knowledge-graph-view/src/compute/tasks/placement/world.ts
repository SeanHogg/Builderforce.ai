import { explodeWorldBuilding, interiorCameraTarget, WORLD_CAMERA, WORLD_COMPACT_BREAKPOINT, WORLD_COLOR_TOKENS, WORLD_GEOMETRY, worldElevatorFloors, worldPlacement,
    type DesignToken, type WorldBox } from '@builderforce/agent-world/placement';
import type { KnowledgeGraph } from '@seanhogg/builderforce-memory/knowledge';
import { MARK_TYPE_ORDER } from '../../../shapes';
import { TYPE_FORM } from '../../../stage/marks/forms';
import { toneIndex } from '../../../stage/tones';
import type { Placement, Vec3 } from '../../../stage/types';
import type { ThemeTone } from '../../../scene/themeTokens';
import { fileNodesOf } from '../../../surface/outlineGraph';
import { groupWorldStations } from '../../../surface/transit/worldBuilding';
import { parseWorldLayerRef } from '../../../surface/transit/worldFloor';
import type { StageModel } from '../stageModel';
import { anchorHidden, draftFor, hide, show } from './anchor';
import { chipLabel } from './chipLabel';
import { placeLevel } from './level';
import { OUTLINE_SPAN, U } from './levelGeometry';
import { polylineBatch } from './links';
import { placementKeyOf, drillFrameOf, type PlacementReq } from './request';
import { symbolSlots } from './symbolSlots';
import { graphWorld } from './worldModel';

const COLORS: Readonly<Partial<Record<DesignToken, ThemeTone>>> = {
    [WORLD_COLOR_TOKENS.district]: 'district', [WORLD_COLOR_TOKENS.envelope]: 'envelope',
    [WORLD_COLOR_TOKENS.grid]: 'grid', [WORLD_COLOR_TOKENS.road]: 'road', [WORLD_COLOR_TOKENS.wall]: 'worldWall',
    [WORLD_COLOR_TOKENS.border]: 'border',
    [WORLD_COLOR_TOKENS.roomFloor]: 'roomFloor', [WORLD_COLOR_TOKENS.accent]: 'worldAccent',
};
const radToDeg = 180 / Math.PI;
const unit = ([x, y, z]: Vec3): Vec3 => [x * U, (y - WORLD_GEOMETRY.districtHeight) * U, z * U];

export function placeWorld(g: KnowledgeGraph, model: StageModel, req: PlacementReq): Placement {
    const frame = drillFrameOf(req.drill);
    if (frame?.level === 'class' || frame?.level === 'function') return placeLevel(g, model, req);
    const layer = frame?.level === 'layer' ? parseWorldLayerRef(frame.ref) : null;
    const buildingId = frame?.level === 'package' ? frame.ref : layer?.buildingId;
    const survey = graphWorld(g, model, new Set(req.hiddenStations), frame, req.height);
    const city = worldPlacement(survey);
    const groups = groupWorldStations(model.stations);
    const canonicalId = buildingId === undefined ? undefined : groups.byStation.get(buildingId)?.id;
    const open = city.buildings.find(b => b.id === canonicalId);
    const interior = open && explodeWorldBuilding(open);
    const selectedFloor = open?.storeys.find(s => s.layerId === layer?.layerId)?.index;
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
    const box = (b: WorldBox, wireframe = false, context = false) => {
        const [x, y, z] = b.center, [w, h, d] = b.size;
        const min = unit([x - w / 2, (y - h / 2) * depth, z - d / 2]);
        const max = unit([x + w / 2, (y + h / 2) * depth, z + d / 2]);
        minX = Math.min(minX, min[0]); maxX = Math.max(maxX, max[0]);
        minY = Math.min(minY, min[1]); maxY = Math.max(maxY, max[1]);
        minZ = Math.min(minZ, min[2]); maxZ = Math.max(maxZ, max[2]);
        planes.push({ kind: 'room', min, max, tone: toneIndex(context ? 'grid' : COLORS[b.tone] ?? 'room'), ...(wireframe || context ? { wireframe: true } : {}) });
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
    if (open && interior) {
        for (const floor of interior.floors) {
            const context = selectedFloor !== undefined && selectedFloor !== floor.index;
            box(floor.plate, false, context); box(floor.glass, true, context);
            captions.push({ text: floor.label, position: unit(floor.labelAt), anchor: 'start', tone: toneIndex('text'), project: true });
            for (const room of floor.rooms) {
                box(room.room, false, context);
                const roomSlot = nodeSlot.get(room.id);
                if (roomSlot !== undefined) doors[roomSlot] = unit(room.agentAnchor);
                if (context) {
                    const slot = nodeSlot.get(room.id);
                    if (slot !== undefined) hide(draft, slot, ...unit(room.agentAnchor));
                    continue;
                }
                box(room.door); box(room.cap);
                pick(nodeSlot.get(room.id), room.label, [room.cap.center[0], room.cap.center[1] + room.cap.size[1] / 2, room.cap.center[2]], room.cap.size[0], room.cap.size[2], 1, 'file');
            }
        }
    } else if (buildingId === undefined && frame?.level !== 'layer') {
        const dirs = new Map(marks.keys.flatMap((key, i) => key.startsWith('dir:') ? [[key.slice(4), i] as const] : []));
        if (city.districts.length) {
            const r = WORLD_GEOMETRY.plazaRadius;
            minX = minZ = -r * U; maxX = maxZ = r * U;
            planes.push({ kind: 'disc', min: unit([-r, 0.1, -r]), max: unit([r, 0.1, r]), tone: toneIndex('plaza') });
        }
        for (const district of city.districts) {
            box(district.plate);
            const slot = dirs.get(district.id);
            if (slot !== undefined && !frame && district.id) pick(slot, district.label, district.labelAt, 1, 1, district.buildingIds.length, 'system', district.id);
            else captions.push({ text: district.label, position: unit(district.labelAt), anchor: 'middle', tone: toneIndex('text'), project: true });
        }
        for (const building of city.buildings) {
            for (const storey of building.storeys) {
                box(storey.body); box(storey.seam);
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
            for (const station of groups.byStation.get(building.id)?.stations ?? []) {
                if (station.id === building.id) continue;
                const slot = model.stationSlot.get(station.id);
                const buildingSlot = model.stationSlot.get(building.id);
                if (slot !== undefined && buildingSlot !== undefined) {
                    entries[slot] = buildingSlot;
                    hide(draft, slot, ...unit(building.door));
                }
            }
            pick(model.stationSlot.get(building.id), building.label, [x, y + building.cap.size[1] / 2, z], building.footprint,
                building.footprint, building.storeys.reduce((sum, floor) => sum + floor.rooms.length, 0), 'component');
        }
        links.push(polylineBatch('hall', city.districts.map(({ road }) => ({
            pts: [unit([WORLD_GEOMETRY.plazaRadius * Math.sin(road.yaw), road.height, WORLD_GEOMETRY.plazaRadius * Math.cos(road.yaw)]), unit([road.center[0] * 2, road.height, road.center[2] * 2])],
            width: road.width * U, tone: toneIndex('road'), dash: 0, flags: 0,
        })), 'world'));
    }
    if (!Number.isFinite(minX)) minX = maxX = minZ = maxZ = 0;
    const target = open && interior ? interiorCameraTarget(open.position[0], open.position[2], interior.floors.length, selectedFloor ?? null)
        : { target: city.camera.target, distance: city.camera.distance };

    const fitRadius = Math.max(U, Math.hypot(maxX - minX, maxY - minY, maxZ - minZ) / 2);
    const singleCity = city.districts.length <= 4 && maxZ - minZ < 64 * U && city.buildings.length > 0;
    const center: Vec3 = !open && (!singleCity || city.districts.length < 3) ? [(minX + maxX) / 2, (minY + maxY) / 2, (minZ + maxZ) / 2] : unit(target.target);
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
        ...(floors && open ? { worldFloors: { buildingId: open.id, floors: floors.map(({ layerId, label, number, selected }) => ({ layerId, label, number, selected })) } } : {}),
        level: { level: frame?.level ?? 'world', ref: frame?.ref ?? null, name: open?.label ?? frame?.ref ?? model.strings.root ?? '',
            children, total: children.length, notOnMap: { stations: 0, files: 0, examples: [] } },
    };
}
