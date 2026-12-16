import { describe, expect, it } from 'vitest';
import type { AgentWorldRow } from '../../../viewSpec/agentWorldTypes';
import { readHandleTag } from '../../interaction/affordances';
import { BOARD, KIOSK, boardPad, cardSlots, classifyPlaces, hqPlaceKind, hqRow, kioskSlots, placeHandle, screenKind } from './hqLayout';
import { HQ_DOOR_GAP, HQ_FRONT_SHARE, hqShell } from './hqShell';
import { LANDMARK_KINDS, isLandmarkKind } from '../landmarks/landmarkSites';

/** A row with any landmark name (the union grows as packages add kinds). */
const row = (id: string, landmark?: string): AgentWorldRow => ({ id, title: id, ...(landmark ? { landmark } : {}) }) as unknown as AgentWorldRow;

describe('the HQ quarter layout', () => {
    it('sorts places by what they are drawn as and leaves docks and other layers\' landmarks alone', () => {
        const places = [
            { id: 'object:a', title: 'PRD', landmark: 'card' as const },
            { id: 'object:s', title: 'shop-site', landmark: 'site' as const },
            { id: 'object:m', title: 'Drone', landmark: 'model' as const },
            { id: 'canvas:graph', title: 'Graph' },
            { id: 'dock:files', title: 'Files' },
            { id: 'object:b', title: 'Idea' },
        ];
        const split = classifyPlaces(places);
        expect(split.cards.map((row) => row.id)).toEqual(['object:a', 'object:b']);
        expect(split.lots.map((row) => row.id)).toEqual(['object:s']);
        expect(split.kiosks.map((row) => row.id)).toEqual(['canvas:graph']);
        expect(hqPlaceKind({ id: 'dock:ads', title: 'Ads' })).toBeNull();
        expect(hqPlaceKind(row('place:LAUNCH', 'launch'))).toBeNull();
        expect(hqPlaceKind(row('object:g', 'game'))).toBeNull();
        expect(hqPlaceKind(row('place:APP', 'app'))).toBe('kiosk');
        expect(hqPlaceKind(row('place:HQ', 'hq'))).toBeNull();
    });

    it('lays the design board out: three cards a row, 4.2 apart, the short second row centred', () => {
        const slots = cardSlots(5);
        expect(slots.slice(0, 3)).toEqual([{ x: -4.2, z: -13.6 }, { x: 0, z: -13.6 }, { x: 4.2, z: -13.6 }]);
        expect(slots[3]!.x).toBeCloseTo(-2.1);
        expect(slots[4]!.x).toBeCloseTo(2.1);
        expect(slots[3]!.z).toBeCloseTo(-17);
    });

    it('sizes the pad round the rows (the design 14.4 × 7.6 for two rows) and draws none without a card', () => {
        expect(boardPad(0)).toBeNull();
        const two = boardPad(5)!;
        expect(two.width).toBe(BOARD.width);
        expect(two.depth).toBeCloseTo(7.6);
        expect(two.z).toBeCloseTo(-15.3);
        expect(boardPad(1)!.z).toBeCloseTo(BOARD.firstZ);
    });

    it('stands kiosks on an arc in front of the HQ, each facing it', () => {
        const [one] = kioskSlots(1);
        expect(one!.x).toBeCloseTo(0);
        expect(one!.z).toBeCloseTo(KIOSK.radius);
        expect(Math.abs(one!.yaw)).toBeCloseTo(Math.PI);
        const slots = kioskSlots(3);
        expect(slots[0]!.x).toBeLessThan(0);
        expect(slots[2]!.x).toBeGreaterThan(0);
        for (const slot of slots) expect(Math.hypot(slot.x, slot.z)).toBeCloseTo(KIOSK.radius);
        const many = kioskSlots(KIOSK.perRing + 1);
        expect(Math.hypot(many.at(-1)!.x, many.at(-1)!.z)).toBeCloseTo(KIOSK.radius + KIOSK.ringGap);
    });

    it('picks each kiosk screen from the row landmark, never the id; a door sign otherwise', () => {
        expect(screenKind(row('canvas:a', 'app'))).toBe('app');
        expect(screenKind(row('canvas:b', 'insights'))).toBe('insights');
        expect(screenKind(row('canvas:c', 'terminal'))).toBe('terminal');
        expect(screenKind(row('place:APP'))).toBe('door');
        expect(screenKind(row('place:TERMINAL'))).toBe('door');
        expect(screenKind(row('tour'))).toBe('door');
    });

    it('regression: every object this layer draws (lot, card, kiosk, the HQ) carries a badge tag keyed by its place row', () => {
        const rows = [row('object:s', 'site'), row('object:c', 'card'), row('object:n'), row('canvas:app', 'app'), row('canvas:graph'), row('place:HQ', 'hq')];
        const split = classifyPlaces(rows);
        const drawn = [...split.lots, ...split.cards, ...split.kiosks, hqRow(rows)!];
        expect(drawn.map((r) => r.id).sort()).toEqual(['canvas:app', 'canvas:graph', 'object:c', 'object:n', 'object:s', 'place:HQ']);
        for (const r of drawn) {
            const tag = readHandleTag(placeHandle(r));
            expect(tag, r.id).not.toBeNull();
            expect(tag!.key).toBe(r.id);
            expect(tag!.name).toBe(r.id);
        }
        expect(readHandleTag(placeHandle(row('object:s', 'site'), true))!.running).toBe(true);
        expect(readHandleTag(placeHandle(row('object:s', 'site')))!.running).toBeUndefined();
        expect(hqRow([row('canvas:graph')])).toBeUndefined();
    });

    it('regression: no row is drawn by both this layer and the landmarks layer', () => {
        const kinds = [...LANDMARK_KINDS, 'site', 'card', 'hq', 'board', 'app', 'insights', 'terminal', undefined];
        const rows = kinds.flatMap((kind) => [row(`object:${kind}`, kind), row(`place:${kind}`, kind)]);
        for (const r of rows) {
            if (isLandmarkKind(r.landmark)) expect(hqPlaceKind(r)).toBeNull();
        }
        const split = classifyPlaces(rows);
        const mine = [...split.cards, ...split.lots, ...split.kiosks];
        expect(mine.some((r) => isLandmarkKind(r.landmark))).toBe(false);
        expect(mine.length).toBeGreaterThan(0);
    });

});

describe('the HQ shell', () => {
    it('builds three full walls and two low front walls either side of the door gap', () => {
        const shell = hqShell(14, 10.4, 4.2);
        expect(shell.walls.map((wall) => wall.id)).toEqual(['back', 'left', 'right', 'frontLeft', 'frontRight']);
        const left = shell.walls.find((wall) => wall.id === 'frontLeft')!;
        const right = shell.walls.find((wall) => wall.id === 'frontRight')!;
        expect(left.size[1]).toBeCloseTo(4.2 * HQ_FRONT_SHARE);
        expect(right.at[0] - right.size[0] / 2 - (left.at[0] + left.size[0] / 2)).toBeCloseTo(HQ_DOOR_GAP);
        expect(shell.floor.size).toEqual([14, 0.1, 10.4]);
        expect(shell.floorTop).toBeCloseTo(0.05);
    });

    it('leaves the front open when the room is narrower than the door', () => {
        expect(hqShell(3, 6, 2.4).walls.map((wall) => wall.id)).toEqual(['back', 'left', 'right']);
    });
});
