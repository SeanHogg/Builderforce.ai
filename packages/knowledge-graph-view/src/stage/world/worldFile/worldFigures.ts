/**
 * All that stands round the office, drawn into a 3D file in its real shapes: the island with its scenery and roads, the towns, the
 * kiosks, the landmarks, the website lots, the board's objects and the sessions' ground, each a named part where the World stands it.
 * From the rows, the layout and the sessions alone, never from the live scene. Design units. Pure three.js.
 */

import type { TwinModel } from '@builderforce/stage3d/models';
import { fixedSites, sitesAsLaid, spotRect, type WorldLayout } from '@builderforce/creation-canvas-contract';
import { U } from '../../../compute/tasks/placement/levelGeometry';
import type { ThemeColors, WorldColors } from '../../../scene/themeTokens';
import type { AgentWorldRow } from '../../../viewSpec/agentWorldTypes';
import { standsOnGround, takenGround, type WorldSessions } from '../../../viewSpec/sessions/worldSessions';
import { BOARD, boardPadFor, cardSlots } from '../board/boardLayout';
import { hqAt } from '../build/hqAt';
import { fieldObjects } from '../field/fieldObjects';
import { fenceBoxes } from '../field/fence';
import { Ribbons, toneOf } from '../field/ribbons';
import type { HqRoomSize } from '../hq/hqLayout';
import { KIOSK, kioskStands } from '../kiosk/kioskLayout';
import { KIOSK_BODY, KIOSK_LIGHTS, type KioskTone } from '../kiosk/kioskSolids';
import { gateRoad, type LandmarkAnchor, type Triple } from '../landmarks/landmarkSites';
import { kioskTones, landmarkTones } from '../landmarks/landmarkTones';
import { lotShape, lotStands, type LotBox } from '../lots/lotLayout';
import { lotColours, type LotColours } from '../lots/lotView';
import { isLandmarkAnchor, placeAnchors } from '../placeAnchors';
import { rowsIn } from '../placeRegistry';
import { drawArea } from '../sessions/areaRibbons';
import { groundRectOfArea } from '../sessions/sessionGround';
import type { Solid } from '../solids/solidModel';
import { groundGeometry } from '../terrain/groundMesh';
import { sceneryLayout } from '../terrain/sceneryLayout';
import { placeRooms, townsAsLaid } from '../terrain/useSceneryGround';
import { townSolids } from '../towns/townSolids';
import { townStands } from '../towns/townStands';
import { LANDMARK_FIGURES, roadPart } from './landmarkFigures';
import { ModelBuilder } from './modelBuilder';
import { addObjects } from './objectFigures';

/** The colours of the theme the person looks at. */
export interface WorldPaint { colors: ThemeColors; world: WorldColors }

export interface WorldFigures {
    /** Every row, the towns' too, as the workspace laid them out (`rowsAsLaid`). */
    rows: readonly AgentWorldRow[];
    layout: WorldLayout;
    sessions?: Pick<WorldSessions, 'list' | 'taken' | 'entered'> | undefined;
    room: HqRoomSize;
    paint: WorldPaint;
    /** What a part is called: a row's own name, or what it is where that may not leave the workspace. */
    nameOf(row: AgentWorldRow, fallback: string): string;
    sessionName(id: string): string;
}

/** The ids of the models made here. */
export type FigureId = (part: string) => string;

/** One model has no more parts than this: the next things go into another one. */
const MOST_NODES = 4_000;
/** The island lies this far under what is painted on it, as on the stage. */
const DROP = 0.02;
const INK_Y = 0.1;
const FLOOR = { height: 0.03, opacity: 0.55 } as const;

const boxOf = <Tone extends string>(tone: Tone, { at: [x, y, z], size: [w, h, d] }: LotBox): Solid<Tone> => ({ shape: 'box', x, y: y - h / 2, z, w, h, d, tone });

function addLandmark(into: ModelBuilder, anchor: LandmarkAnchor, name: string, { colors, world }: WorldPaint): void {
    const row = anchor.rows[0]!, { solids, parts = [] } = LANDMARK_FIGURES[anchor.kind], road = gateRoad(anchor), tones = landmarkTones(colors, world);
    const node = into.node(name, { at: anchor.position, yaw: anchor.yaw ?? 0 });
    into.solids(node, solids, tones, undefined, `landmark|${anchor.kind}`);
    if (road) into.figure(node, roadPart(road), tones);
    // A creation with a file of its own stands as that file (`creationFiles`).
    if (!row.model) for (const part of parts) into.figure(node, part, tones);
}

function addPlaces(into: ModelBuilder, { rows, room, paint, nameOf }: WorldFigures): void {
    const { colors, world } = paint, far = ([x, , z]: Triple) => Math.max(Math.abs(x), Math.abs(z)) + KIOSK.width;
    for (const anchor of placeAnchors(rows, 1, room)) {
        if (!isLandmarkAnchor(anchor)) continue;
        addLandmark(into, anchor, nameOf(anchor.rows[0]!, anchor.kind), paint);
        into.covers(far(anchor.position), anchor.label[1]);
    }
    for (const town of townStands(rows)) {
        into.solids(into.node(nameOf(town.row, 'town')), townSolids(town), world);
        into.covers(Math.max(Math.abs(town.x) + town.width / 2, Math.abs(town.z) + town.depth / 2), Math.max(1, ...town.buildings.map(({ height }) => height)));
    }
    const kiosks = rowsIn(rows, 'kiosk'), tones: Record<KioskTone | 'screen', string> = { ...kioskTones(colors, world), light: colors.accent, screen: colors.bg };
    const face: Solid<'screen'> = { shape: 'box', x: 0, y: KIOSK.bodyY - KIOSK.screenHeight / 2, z: 0, w: KIOSK.screenWidth, h: KIOSK.screenHeight, d: KIOSK.depth + 0.02, unlit: true, tone: 'screen' };
    kioskStands(kiosks).forEach(({ x, z, yaw }, i) => {
        into.solids(into.node(nameOf(kiosks[i]!, 'kiosk'), { at: [x, 0, z], yaw }), [...KIOSK_BODY, ...KIOSK_LIGHTS, face], tones, undefined, 'kiosk');
        into.covers(far([x, 0, z]), KIOSK.captionY);
    });
    const lots = rowsIn(rows, 'lot');
    lotStands(lots).forEach((stand, i) => {
        const { x, z, scale, pad, buildings } = lotShape(i, undefined, stand), own: Solid<keyof LotColours>[] = [boxOf('pad', pad)];
        for (const { storeys, roof } of buildings) own.push(...storeys.map((storey) => boxOf('body' as const, storey)), boxOf('roof', roof));
        into.solids(into.node(nameOf(lots[i]!, 'website'), { at: [x, 0, z], scale: [scale, scale, scale] }), own, { ...lotColours(i, colors, world) });
        into.covers(far([x, 0, z]) + pad.size[0], 4);
    });
}

/** A card nobody put on the ground lies on the pad behind the HQ. */
function addCards(into: ModelBuilder, { rows, paint: { colors, world }, nameOf }: WorldFigures): void {
    const cards = rowsIn(rows, 'card').filter(({ object }) => !object), pad = boardPadFor(rowsIn(rows, 'board').length, cards.length);
    const tones = { pad: colors.plaza, paper: world.objectPaper, band: colors.accent };
    if (pad) into.solids(into.node('board'), [{ shape: 'box', x: pad.x, y: 0, z: pad.z, w: pad.width, h: 0.06, d: pad.depth, tone: 'pad' as const }], tones);
    const { cardWidth: w, cardDepth: d, cardY } = BOARD;
    cardSlots(cards.length).forEach(({ x, z }, i) => into.solids(into.node(nameOf(cards[i]!, 'card'), { at: [x, 0, z] }), [
        { shape: 'box', x: 0, y: 0.06, z: 0, w, h: cardY - 0.06, d, tone: 'paper' as const }, { shape: 'box', x: 0, y: 0.06, z: -d / 2 + 0.15, w, h: cardY - 0.05, d: 0.3, tone: 'band' as const },
    ], tones, undefined, 'card'));
}

/** The fenced areas and the drawings. */
function addOnGround(into: ModelBuilder, { rows, paint: { colors, world }, nameOf }: WorldFigures): void {
    for (const row of rowsIn(rows, 'frame')) {
        if (!row.object) continue;
        const { x, z, width, depth } = row.object, node = into.node(nameOf(row, 'area'), { at: [x, 0, z] });
        into.solids(node, fenceBoxes(width, depth).map((box) => boxOf('post', box)), { post: world.placeTrim }, undefined, `fence|${width}|${depth}`);
        into.figure(node, { shape: ['box', width, FLOOR.height, depth], tone: 'floor', at: [[0, FLOOR.height / 2, 0]], opacity: FLOOR.opacity }, { floor: colors.accentSoft });
    }
    for (const row of rowsIn(rows, 'ink')) {
        if (!row.object?.ink) continue;
        const ribbons = new Ribbons(), { x, z, ink } = row.object;
        for (const { points, width, colour, opacity, text } of ink) if (!text) ribbons.strip(points, width / 2, INK_Y, toneOf(colour, opacity));
        into.ribbons(into.node(nameOf(row, 'drawing'), { at: [x, 0, z] }), ribbons);
    }
}

function addSessions(into: ModelBuilder, { sessions, sessionName, paint: { world } }: WorldFigures): void {
    for (const { id, stand } of (sessions?.list ?? []).filter(standsOnGround)) {
        const ribbons = new Ribbons();
        drawArea(ribbons, groundRectOfArea(stand.area), stand.area.hue, id === sessions?.entered, world.sessionLine);
        into.ribbons(into.node(sessionName(id)), ribbons);
    }
}

function addIsland(into: ModelBuilder, { rows, room, layout, sessions, paint: { world } }: WorldFigures): void {
    const geometry = groundGeometry(world);
    geometry.computeBoundingSphere();
    into.covers(geometry.boundingSphere!.radius, 1);
    into.ground(into.node('island', { at: [0, -DROP, 0] }), geometry);
    into.solids(into.node('landscape'), sceneryLayout('full', takenGround(sessions), {
        places: [...placeRooms(placeAnchors(rows, U, room)), ...Object.values(layout.things).map(spotRect)],
        towns: townsAsLaid(rows), sites: sitesAsLaid(fixedSites(), layout), layout,
    }), world);
}

/** A creation that is a 3D file of its own, and where it stands: on top of its plinth, measured from the office. */
export interface CreationFile { row: AgentWorldRow; at: Triple }

export function creationFiles({ rows, room }: Pick<WorldFigures, 'rows' | 'room'>): CreationFile[] {
    const hq = hqAt(rows);
    return placeAnchors(rows, 1, room).filter(isLandmarkAnchor).flatMap(({ rows: [row], position: [x, , z] }) => (row?.model ? [{ row, at: [x - hq.x, 0, z - hq.z] as Triple }] : []));
}

/** The models that hold it all, each measured from the office, wherever people moved that. */
export function worldFigures(from: WorldFigures, name: string, idOf: FigureId): TwinModel[] {
    const hq = hqAt(from.rows), builders: ModelBuilder[] = [];
    const next = (): ModelBuilder => { builders.push(new ModelBuilder(idOf(String(builders.length + 1)), name, [-hq.x, 0, -hq.z])); return builders.at(-1)!; };
    const open = (): ModelBuilder => { const last = builders.at(-1); return last && last.count < MOST_NODES ? last : next(); };
    addIsland(open(), from);
    addPlaces(open(), from);
    addCards(open(), from);
    addOnGround(open(), from);
    addSessions(open(), from);
    const standing = new Set(rowsIn(from.rows, 'card').map(({ id }) => id));
    addObjects([...fieldObjects(from.rows).values()].filter(({ row }) => standing.has(row.id)), from.paint.world, ({ row }) => from.nameOf(row, 'object'), open);
    return builders.flatMap((builder) => builder.model() ?? []);
}
