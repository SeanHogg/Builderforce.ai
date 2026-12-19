import { describe, expect, it } from 'vitest';
import type { AgentWorldRow } from '../../viewSpec/agentWorldTypes';
import { readHandleTag } from '../interaction/affordances';
import { placeHandle, placeName, sharedPlaceHandle } from './placeHandle';
import { classifyPlaces, rowsIn } from './placeRegistry';

/** A row with any landmark name (the union grows as packages add kinds). */
const row = (id: string, landmark?: string): AgentWorldRow => ({ id, title: id, ...(landmark ? { landmark } : {}) }) as unknown as AgentWorldRow;

describe('a place object\'s interaction tag', () => {
    it('regression: every object this layer draws (lot, card, kiosk, the HQ) carries a badge tag keyed by its place row', () => {
        const rows = [row('object:s', 'site'), row('object:c', 'card'), row('object:n'), row('canvas:app', 'app'), row('canvas:graph'), row('place:HQ', 'hq')];
        const split = classifyPlaces(rows);
        const drawn = [...split.lots, ...split.cards, ...split.kiosks, rowsIn(rows, 'hq')[0]!];
        expect(drawn.map((r) => r.id).sort()).toEqual(['canvas:app', 'canvas:graph', 'object:c', 'object:n', 'object:s', 'place:HQ']);
        for (const r of drawn) {
            const tag = readHandleTag(placeHandle(r));
            expect(tag, r.id).not.toBeNull();
            expect(tag!.key).toBe(r.id);
            expect(tag!.name).toBe(r.id);
        }
        expect(readHandleTag(placeHandle(row('object:s', 'site'), true))!.running).toBe(true);
        expect(readHandleTag(placeHandle(row('object:s', 'site')))!.running).toBeUndefined();
        expect(rowsIn([row('canvas:graph')], 'hq')[0]).toBeUndefined();
    });

    it('regression: a shared object\'s name is every row\'s title in order, and its plate and its tag use the same name', () => {
        const rows = [row('canvas:chat'), row('canvas:room')];
        expect(placeName(rows)).toBe('canvas:chat · canvas:room');
        expect(placeName([row('only')])).toBe('only');
        expect(placeName([])).toBe('');
        expect(readHandleTag(sharedPlaceHandle(rows, null))!.name).toBe(placeName(rows));
    });
});
