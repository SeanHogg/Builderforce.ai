/**
 * Issue 1 (the Canvas World vs its mockup): on a fresh guest Canvas every place read as a tag with nothing under it. Every
 * place the web Canvas emits (`BoardAgentWorld`: each board surface's door, an app made, the Terminal, the six connector
 * docks and the presentation tour) must stand as an object at its mockup home inside the plaza's place field, with its plate
 * on that object; a landmark kind must resolve to a builder that draws meshes.
 */
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { AgentWorldRow } from '../../viewSpec/agentWorldTypes';
import { CANVAS_DOCK_IDS, CANVAS_SURFACE_IDS, SURFACE_LANDMARKS, TOUR_LANDMARK } from '../../viewSpec/placeLandmarks';
import { KG_TOKENS, WORLD_TOKENS, type ThemeColors, type WorldColors } from '../../scene/themeColors';
import { U } from '../../compute/tasks/placement/levelGeometry';
import { isLandmarkAnchor, placeAnchors, type PlaceAnchor } from './placeAnchors';
import { isLandmarkKind } from './landmarks/landmarkSites';
import { PLACE_BUILDERS } from './landmarks/placeBuilders';
import { landmarkTones } from './landmarks/landmarkTones';
import { placeEntryOf } from './placeRegistry';

// A builder's idle loop and line sets read the canvas's frame loop; outside a canvas they are inert.
vi.mock('@react-three/fiber', () => ({ useFrame: () => {}, useThree: (pick?: (state: { invalidate: () => void }) => unknown) => (pick ? pick({ invalidate: () => {} }) : {}) }));

/** The rows `BoardAgentWorld` hands the World on a fresh session (reading `room`, so the Room surface is the HQ's own). */
const CANVAS_PLACES: AgentWorldRow[] = [
    ...CANVAS_SURFACE_IDS.filter((id) => id !== 'room').map((id): AgentWorldRow => ({ id: `canvas:${id}`, title: id, landmark: SURFACE_LANDMARKS[id] })),
    { id: 'object:app1', title: 'Phone line', landmark: SURFACE_LANDMARKS.app },
    { id: 'canvas:terminal', title: 'Terminal', landmark: 'terminal' },
    ...CANVAS_DOCK_IDS.map((id): AgentWorldRow => ({ id: `dock:${id}`, title: id, landmark: id })),
    { id: 'tour', title: 'Presentation', landmark: TOUR_LANDMARK },
];

const colors = Object.fromEntries(Object.entries(KG_TOKENS).map(([tone]) => [tone, '#59636f'])) as ThemeColors;
const world = Object.fromEntries(Object.entries(WORLD_TOKENS).map(([tone]) => [tone, '#59636f'])) as WorldColors;

/**
 * The plaza's place field (mockup units): where the design stands its place objects round the HQ — the PLACES table's homes
 * (M:1084-1104), the kiosk arcs, the board pad, the connector docks behind the creations and up to twelve plinths a creation
 * kind — with a landmark's footprint (6) of margin. The ground (`GROUND_SIZE`) runs far past it; nothing stands out there.
 */
const PLACE_FIELD = { minX: -56, maxX: 56, minZ: -54, maxZ: 34 } as const;

/** The anchor's object and its plate both stand inside the {@link PLACE_FIELD}. */
function inPlaceField(anchor: Pick<PlaceAnchor, 'position' | 'label'>): boolean {
    return [anchor.position, anchor.label].every(([x, , z]) => x >= PLACE_FIELD.minX * U && x <= PLACE_FIELD.maxX * U
        && z >= PLACE_FIELD.minZ * U && z <= PLACE_FIELD.maxZ * U);
}

describe('every Canvas place stands as its object', () => {
    it('regression: every landmark kind the Canvas emits resolves to a builder that draws meshes', () => {
        const tones = landmarkTones(colors, world);
        const kinds = [...new Set(CANVAS_PLACES.map((row) => row.landmark).filter(isLandmarkKind))];
        expect(kinds).toEqual(expect.arrayContaining(['knowledge', 'ops', 'launch', ...CANVAS_DOCK_IDS]));
        for (const kind of kinds) {
            const Builder = PLACE_BUILDERS[kind];
            expect(Builder, kind).toBeTypeOf('function');
            const markup = renderToStaticMarkup(<Builder tones={tones} motion={false} busy={false} />);
            expect(markup.match(/<(mesh|primitive)\b/g)?.length ?? 0, kind).toBeGreaterThan(0);
        }
    });

    it('regression: every Canvas place resolves to an anchor (an object the world draws), each inside the plaza\'s place field', () => {
        const anchors = placeAnchors(CANVAS_PLACES);
        const opened = new Set(anchors.flatMap((anchor) => anchor.rows.map((row) => row.id)));
        // Board cards lie on the pad and lots stand on their own lot layout; every other row has a place anchor.
        const drawnElsewhere = (row: AgentWorldRow) => ['card', 'lot'].includes(placeEntryOf(row).group);
        expect(CANVAS_PLACES.filter((row) => !drawnElsewhere(row) && !opened.has(row.id)).map((row) => row.id)).toEqual([]);
        for (const anchor of anchors) expect(inPlaceField(anchor), anchor.id).toBe(true);
        expect(inPlaceField({ position: [(PLACE_FIELD.maxX + 1) * U, 0, 0], label: [0, 0, 0] })).toBe(false);
    });

    it('regression: a landmark\'s and a kiosk\'s plate pins on its own object (its tag sits on it, never beside it)', () => {
        for (const anchor of placeAnchors(CANVAS_PLACES)) {
            if (!isLandmarkAnchor(anchor) && anchor.group !== 'kiosk') continue;
            expect([anchor.label[0], anchor.label[2]], anchor.id).toEqual([anchor.position[0], anchor.position[2]]);
            expect(anchor.label[1], anchor.id).toBeGreaterThan(anchor.position[1]);
        }
    });

    it('regression: the knowledge landmark, the ops yard and the launch pad stand at their mockup homes (M:1094, M:1099, M:1101)', () => {
        const at = (id: string) => { const a = placeAnchors(CANVAS_PLACES).find((anchor) => anchor.id === id)!; return [a.position[0] / U, a.position[2] / U]; };
        expect(at('landmark:knowledge')).toEqual([-25, 25]);
        expect(at('landmark:ops')).toEqual([-10, 14.5]);
        expect(at('landmark:launch')).toEqual([0, -30]);
    });
});
