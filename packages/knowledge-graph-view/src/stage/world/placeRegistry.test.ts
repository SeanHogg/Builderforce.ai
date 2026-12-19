import { describe, expect, it } from 'vitest';
import type { AgentWorldLandmark, AgentWorldRow } from '../../viewSpec/agentWorldTypes';
import { INTERACT_KINDS } from '../interaction/affordances';
import { LANDMARK_KINDS, LANDMARK_SITES, isLandmarkKind } from './landmarks/landmarkSites';
import { PLACE_BUILDERS } from './landmarks/placeBuilders';
import {
    PLACE_REGISTRY, UNMARKED_DOOR, UNMARKED_OBJECT, classifyPlaces, isKindIn, kindOfPlace, placeEntryOf, rowsIn,
} from './placeRegistry';

/** A row with any landmark name (the union grows as packages add kinds). */
const row = (id: string, landmark?: string): AgentWorldRow => ({ id, title: id, ...(landmark ? { landmark } : {}) }) as unknown as AgentWorldRow;

const KINDS = Object.keys(PLACE_REGISTRY) as AgentWorldLandmark[];

describe('the place registry: what each place kind is in the world', () => {
    it('sorts places by what they are drawn as and leaves docks and other layers\' landmarks alone', () => {
        const places = [
            { id: 'object:a', title: 'PRD', landmark: 'card' as const },
            { id: 'object:s', title: 'shop-site', landmark: 'site' as const },
            { id: 'object:m', title: 'Drone', landmark: 'model' as const },
            { id: 'canvas:graph', title: 'Graph' },
            { id: 'dock:files', title: 'Files', landmark: 'files' as const },
            { id: 'object:b', title: 'Idea' },
        ];
        const split = classifyPlaces(places);
        expect(split.cards.map((row) => row.id)).toEqual(['object:a', 'object:b']);
        expect(split.lots.map((row) => row.id)).toEqual(['object:s']);
        expect(split.kiosks.map((row) => row.id)).toEqual(['canvas:graph']);
        // regression: classifyPlaces is rowsIn per group; a dock, a landmark, a creation and the HQ are none of the three.
        const others = [{ id: 'dock:ads', title: 'Ads', landmark: 'ads' as const }, row('place:LAUNCH', 'launch'), row('object:g', 'game'), row('place:HQ', 'hq')];
        expect(classifyPlaces(others)).toEqual({ cards: [], lots: [], kiosks: [] });
        expect(classifyPlaces([row('place:APP', 'app')]).kiosks.map((r) => r.id)).toEqual(['place:APP']);
        expect(classifyPlaces(places)).toEqual({ cards: rowsIn(places, 'card'), lots: rowsIn(places, 'lot'), kiosks: rowsIn(places, 'kiosk') });
    });

    it('regression: no row is drawn by both this layer and the landmarks layer', () => {
        const kinds = [...LANDMARK_KINDS, 'site', 'card', 'hq', 'board', 'app', 'insights', 'terminal', undefined];
        const rows = kinds.flatMap((kind) => [row(`object:${kind}`, kind), row(`place:${kind}`, kind)]);
        const split = classifyPlaces(rows);
        const mine = [...split.cards, ...split.lots, ...split.kiosks];
        expect(mine.some((r) => isLandmarkKind(r.landmark))).toBe(false);
        expect(mine.length).toBeGreaterThan(0);
    });

    it('has one entry per place kind, and every interaction kind it names is in the grammar', () => {
        for (const kind of KINDS) expect(INTERACT_KINDS, kind).toContain(PLACE_REGISTRY[kind].interact);
        expect(INTERACT_KINDS).toContain(UNMARKED_OBJECT.interact);
        expect(INTERACT_KINDS).toContain(UNMARKED_DOOR.interact);
    });

    it('regression: the landmark group IS the landmark layer\'s kinds: each has exactly one site and one builder', () => {
        const landmarks = KINDS.filter((kind) => PLACE_REGISTRY[kind].group === 'landmark');
        expect([...landmarks].sort()).toEqual([...LANDMARK_KINDS].sort());
        expect(Object.keys(LANDMARK_SITES).sort()).toEqual([...landmarks].sort());
        expect(Object.keys(PLACE_BUILDERS).sort()).toEqual([...landmarks].sort());
        for (const kind of KINDS) expect(isLandmarkKind(kind), kind).toBe(landmarks.includes(kind));
    });

    it('regression: only kiosks name a screen, and only the sources mast is haloed while an agent works there', () => {
        for (const kind of KINDS) {
            const entry: { group: string; screen?: string; highlightWhenBusy?: true } = PLACE_REGISTRY[kind];
            if (entry.screen) expect(entry.group, kind).toBe('kiosk');
        }
        expect(KINDS.filter((kind) => (PLACE_REGISTRY[kind] as { highlightWhenBusy?: true }).highlightWhenBusy)).toEqual(['sources']);
    });

    it('regression: looks a row up by its landmark, never its id; a row with none is a card when it is a canvas object, a door kiosk otherwise', () => {
        expect(placeEntryOf(row('canvas:x', 'site'))).toBe(PLACE_REGISTRY.site);
        expect(placeEntryOf(row('object:x', 'launch'))).toBe(PLACE_REGISTRY.launch);
        expect(placeEntryOf(row('object:x'))).toBe(UNMARKED_OBJECT);
        expect(placeEntryOf(row('canvas:x'))).toBe(UNMARKED_DOOR);
        expect(placeEntryOf(row('canvas:x', 'toString'))).toBe(UNMARKED_DOOR);
        expect(kindOfPlace(row('APP'))).toBe('door');
        expect(kindOfPlace(row('object:x', 'insights'))).toBe(PLACE_REGISTRY.insights.interact);
    });

    it('finds the rows one group draws, in the host order', () => {
        const places = [row('canvas:chat', 'hq'), row('canvas:graph', 'board'), row('canvas:room', 'hq'), row('dock:files', 'files')];
        expect(rowsIn(places, 'hq').map((r) => r.id)).toEqual(['canvas:chat', 'canvas:room']);
        expect(rowsIn(places, 'board').map((r) => r.id)).toEqual(['canvas:graph']);
        expect(rowsIn(places, 'landmark').map((r) => r.id)).toEqual(['dock:files']);
        expect(rowsIn([row('canvas:graph')], 'hq')).toEqual([]);
    });

    it('regression: isKindIn answers from the registry entry, never a second table, and knows no inherited key', () => {
        for (const kind of KINDS) expect(isKindIn('landmark', kind), kind).toBe(PLACE_REGISTRY[kind].group === 'landmark');
        expect(isKindIn('kiosk', 'terminal')).toBe(true);
        expect(isKindIn('landmark', 'toString')).toBe(false);
        expect(isKindIn('landmark', undefined)).toBe(false);
        for (const kind of KINDS) expect(isLandmarkKind(kind), kind).toBe(isKindIn('landmark', kind));
    });
});
