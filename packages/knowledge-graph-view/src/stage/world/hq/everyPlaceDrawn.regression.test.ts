import { describe, expect, it } from 'vitest';
import type { AgentWorldRow } from '../../../viewSpec/agentWorldTypes';
import { CANVAS_DOCK_IDS, CANVAS_SURFACE_IDS, SURFACE_LANDMARKS, TOUR_LANDMARK } from '../../../viewSpec/placeLandmarks';
import { LANDMARK_SITES, isLandmarkKind, landmarkAnchors } from '../landmarks/landmarkSites';
import { PLACE_BUILDERS } from '../landmarks/placeBuilders';
import { LOT } from '../lots/lotLayout';
import { BOARD } from '../board/boardLayout';
import { KIOSK } from '../kiosk/kioskLayout';
import { classifyPlaces, rowsIn } from '../placeRegistry';

/**
 * Every row shape the web Canvas hands the World (`BoardAgentWorld`'s places): each surface's door, a card that is its whole
 * object, an app made, the Terminal, the six connector docks and the presentation tour.
 */
const WEB_PLACES: AgentWorldRow[] = [
    ...CANVAS_SURFACE_IDS.map((id): AgentWorldRow => ({ id: `canvas:${id}`, title: id, landmark: SURFACE_LANDMARKS[id] })),
    { id: 'object:note', title: 'Launch checklist', landmark: 'card' },
    { id: 'object:app1', title: 'Phone line', landmark: SURFACE_LANDMARKS.app },
    { id: 'canvas:terminal', title: 'Terminal', landmark: 'terminal' },
    ...CANVAS_DOCK_IDS.map((id): AgentWorldRow => ({ id: `dock:${id}`, title: id, landmark: id })),
    { id: 'tour', title: 'Presentation', landmark: TOUR_LANDMARK },
];

/** The world's layers that draw the row: the HQ quarter (card, lot, kiosk), a landmark, the HQ room, the board's pad. */
function drawnBy(row: AgentWorldRow, places: readonly AgentWorldRow[]): string[] {
    const split = classifyPlaces(places);
    return [
        split.cards.includes(row) && 'card',
        split.lots.includes(row) && 'lot',
        split.kiosks.includes(row) && 'kiosk',
        landmarkAnchors(places).some((anchor) => anchor.rows.includes(row)) && 'landmark',
        rowsIn(places, 'hq').includes(row) && 'hq',
        rowsIn(places, 'board').includes(row) && 'board',
    ].filter((layer): layer is string => typeof layer === 'string');
}

describe('every place is an object in the world', () => {
    it('regression: every row the web host produces is drawn by exactly one world layer (no Places list needed)', () => {
        const unseen = WEB_PLACES.filter((row) => drawnBy(row, WEB_PLACES).length !== 1)
            .map((row) => `${row.id}: ${drawnBy(row, WEB_PLACES).join(', ') || 'nothing'}`);
        expect(unseen).toEqual([]);
    });

    it('regression: each connector dock is its own landmark with its own builder; Visitors shares the Insights kiosk; the tour stands on the launch pad', () => {
        const anchors = landmarkAnchors(WEB_PLACES);
        for (const id of CANVAS_DOCK_IDS) {
            expect(isLandmarkKind(id), id).toBe(true);
            expect(anchors.find((anchor) => anchor.kind === id)?.rows.map((row) => row.id)).toEqual([`dock:${id}`]);
        }
        const builders = CANVAS_DOCK_IDS.map((id) => PLACE_BUILDERS[id]);
        expect(new Set(builders).size).toBe(CANVAS_DOCK_IDS.length);
        expect(classifyPlaces(WEB_PLACES).kiosks.filter((row) => row.landmark === 'insights').map((row) => row.id))
            .toEqual(['canvas:insights', 'canvas:sessions']);
        expect(anchors.find((anchor) => anchor.kind === 'launch')?.rows.map((row) => row.id)).toEqual(['canvas:launch', 'tour']);
    });

    it('regression: the dock landmarks stand clear of the board pad, the first website lots and every other landmark', () => {
        const lots = [0, 1, 2].map((i) => ({ x: LOT.x + i * LOT.pitchX, z: LOT.z }));
        for (const id of CANVAS_DOCK_IDS) {
            const kind = id;
            const [x, z] = LANDMARK_SITES[kind].home;
            expect(Math.abs(x) > BOARD.width / 2 + 4 || z > -8, `${id} off the board pad`).toBe(true);
            for (const lot of lots) {
                const clear = Math.abs(x - lot.x) > LOT.padWidth / 2 + 3 || Math.abs(z - lot.z) > LOT.padDepth / 2 + 3;
                expect(clear, `${id} off the lot at ${lot.x},${lot.z}`).toBe(true);
            }
            for (const [other, site] of Object.entries(LANDMARK_SITES)) {
                if (other === kind) continue;
                expect(Math.hypot(x - site.home[0], z - site.home[1]), `${id} apart from ${other}`).toBeGreaterThan(8);
            }
        }
    });

    it('regression: every dock clears twelve creation plinths per kind', () => {
        const creations = (['game', 'scene', 'world3d', 'model'] as const).flatMap(landmark =>
            Array.from({ length: 12 }, (_, i) => ({ id: landmark + i, title: landmark, landmark })));
        const anchors = landmarkAnchors(creations, 1);
        expect(anchors).toHaveLength(48);
        for (const dock of CANVAS_DOCK_IDS) {
            const [x, z] = LANDMARK_SITES[dock].home;
            for (const anchor of anchors) {
                expect(Math.hypot(x - anchor.position[0], z - anchor.position[2]), dock + ' / ' + anchor.id).toBeGreaterThan(8);
            }
        }
    });

    // Every kiosk spot's clearance from every landmark home (the docks included) is ../kiosk/kioskLayout.test.ts's.
    it('regression: every dock landmark stands behind the kiosk arcs\' span, so no arc is thinned to clear a dock', () => {
        for (const id of CANVAS_DOCK_IDS) {
            const [x, z] = LANDMARK_SITES[id].home;
            expect(Math.abs(Math.atan2(x, z)), `${id} behind the arcs`).toBeGreaterThan(KIOSK.spread);
        }
    });
});
