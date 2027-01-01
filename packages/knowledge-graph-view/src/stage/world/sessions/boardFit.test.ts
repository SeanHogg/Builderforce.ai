import { describe, expect, it, vi } from 'vitest';
import { areasOverlap, type BoardExtent } from '@builderforce/creation-canvas-contract';

/** A small world of its own, all of it dry, so the rule is tested and not today's map. */
vi.mock('../terrain/worldTerrain', () => ({ WORLD_BOUNDS: { x: -100, y: -100, w: 200, h: 200 }, isDryLand: () => true, fixedSites: () => [] }));

import { boardToGround } from '../field/boardGround';
import { fitBoard, type BoardCorner, type BoardFit } from './boardFit';
import { areaHolds, boardOriginIn, groundRefusal, laySessions, sessionObstacles, type SessionStand, type SessionToLay } from './sessionGround';

const session = (id: string, patch: Partial<SessionToLay> = {}): SessionToLay =>
    ({ id, title: id, createdAt: `2027-01-0${id}`, worldArea: null, objectCount: 2, extent: { minX: 0, minY: 0, maxX: 300, maxY: 200 }, ...patch });
/** What the list of sessions never told: cards far out, and a wide one. */
const WHOLE: BoardExtent = { minX: -500, minY: -400, maxX: 3000, maxY: 1500 };
/** One card dropped far to the right of the others. */
const TO_THE_EAST: BoardExtent = { minX: 0, minY: 0, maxX: 1500, maxY: 400 };
const START: BoardCorner = { minX: 0, minY: 0 };

const areaOf = (stand: SessionStand | undefined) => { if (stand?.on !== 'ground') throw new Error('it has no ground'); return stand.area; };
function holds(stand: SessionStand | undefined, corner: BoardCorner, { minX, minY, maxX, maxY }: BoardExtent): boolean {
    const origin = boardOriginIn(areaOf(stand), corner), from = boardToGround({ x: minX, y: minY }, origin), to = boardToGround({ x: maxX, y: maxY }, origin);
    return areaHolds(areaOf(stand), { x: from.x, y: from.z, w: to.x - from.x, h: to.z - from.z });
}
/** What the host does with a measured board: fit it, and lay everybody again. */
function open(rows: readonly SessionToLay[], extent: BoardExtent | null, corner: BoardCorner = START, held?: BoardFit, taken: { x: number; y: number; w: number; h: number }[] = []) {
    const entered = new Set([rows[0]!.id]), before = laySessions(rows, taken, entered).map(({ stand }) => stand);
    const others = rows.slice(1).map((row, i) => ({ id: row.id, title: row.title, area: areaOf(before[i + 1]) }));
    const fit = fitBoard({ stand: before[0]!, corner, extent, held, mayStand: (area) => !groundRefusal(area, sessionObstacles(others, taken)) });
    const fitted = [{ ...rows[0]!, size: fit.size, ...(fit.spot && { spot: fit.spot }) }, ...rows.slice(1)];
    return { before, fit, fitted, after: laySessions(fitted, taken, entered).map(({ stand }) => stand) };
}

describe('an open board and its session\'s area', () => {
    it('regression: an automatic area too small for the whole board comes to hold all of it, over no other session', () => {
        const { before, fit, after } = open([session('1'), session('2')], WHOLE);
        expect(holds(before[0], START, WHOLE)).toBe(false);
        expect(holds(after[0], fit.corner, WHOLE)).toBe(true);
        expect(areasOverlap(areaOf(after[0]), areaOf(after[1]))).toBe(false);
    });

    it('regression: one card dropped past the edge grows the area where it stands, and nothing else on the ground moves', () => {
        // Open ground on every side of it, as far as these drops reach.
        const rows = [session('1', { size: { w: 15, h: 11 }, spot: { x: -19.5, y: 0.5 } })];
        const held: BoardFit = { corner: START, size: { w: 15, h: 11 }, spot: { x: -19.5, y: 0.5 } };
        for (const dropped of [{ minX: -900, minY: -700, maxX: 500, maxY: 400 }, TO_THE_EAST]) {
            const { before, after, fit, fitted } = open(rows, dropped, START, held);
            expect(holds(before[0], START, dropped)).toBe(false);
            expect(holds(after[0], fit.corner, dropped)).toBe(true);
            expect(areaHolds(areaOf(after[0]), areaOf(before[0]))).toBe(true);
            const was = boardOriginIn(areaOf(before[0]), START), is = boardOriginIn(areaOf(after[0]), fit.corner);
            expect(is.x).toBeCloseTo(was.x);
            expect(is.z).toBeCloseTo(was.z);
            // Settled: measuring it once more changes nothing.
            expect(open(fitted, dropped, fit.corner, fit).fit).toEqual(fit);
        }
    });

    it('regression: growing leaves the other sessions where they are', () => {
        const held: BoardFit = { corner: START, size: { w: 15, h: 11 }, spot: { x: -39.5, y: 0.5 } };
        const { before, after, fit } = open([session('1', { size: held.size, spot: held.spot! }), session('2'), session('3')], TO_THE_EAST, START, held);
        expect(fit.spot).toBeDefined();
        expect(after.slice(1)).toEqual(before.slice(1));
    });

    it('regression: with something in the way the session is laid somewhere else, and holds the board there', () => {
        const stood = areaOf(laySessions([session('1')])[0]!.stand), beside = { x: stood.x + stood.w + 1, y: stood.y, w: 10, h: 10 };
        const { fit, after } = open([session('1')], TO_THE_EAST, START, undefined, [beside]);
        expect(fit.spot).toBeUndefined();
        expect(holds(after[0], fit.corner, TO_THE_EAST)).toBe(true);
        expect(areasOverlap(areaOf(after[0]), beside)).toBe(false);
    });

    it('regression: younger sessions stay put when an older one outgrows its area, gets one more card, and is left and entered again', () => {
        const beyond: BoardExtent = { minX: 0, minY: 0, maxX: 7000, maxY: 1500 };
        for (const extent of [TO_THE_EAST, beyond]) {
            const rows = Array.from({ length: 9 }, (_, i) => session(String(i + 1))), younger = laySessions(rows).slice(1).map(({ stand }) => stand);
            const opened = open(rows, extent);
            expect(opened.after.slice(1)).toEqual(younger);
            // It holds the ground it found, so leaving and coming back finds it there.
            const settled = open(opened.fitted, extent, opened.fit.corner, opened.fit);
            expect(settled.fit.spot).toBeDefined();
            expect(settled.after).toEqual(opened.after);
            expect(laySessions(settled.fitted).map(({ stand }) => stand)).toEqual(opened.after);
            const again = open(settled.fitted, extent, settled.fit.corner, settled.fit);
            expect(again.fit).toEqual(settled.fit);
            expect(again.after).toEqual(opened.after);
            const wider = { ...extent, maxY: extent.maxY + 900 }, more = open(settled.fitted, wider, settled.fit.corner, settled.fit);
            expect(holds(more.after[0], more.fit.corner, wider)).toBe(true);
            expect(more.after.slice(1)).toEqual(younger);
        }
    });

    it('regression: an area that still holds the board keeps its corner', () => {
        expect(open([session('1')], { minX: 60, minY: 40, maxX: 400, maxY: 300 }).fit.corner).toBe(START);
        expect(open([session('1')], null, null).fit.corner).toBeNull();
    });

    it('regression: an area a person placed is never changed, and a card dropped past its far edges moves no other', () => {
        const area = { x: 20, y: 0, w: 14, h: 10, hue: 20 }, rows = [session('1', { worldArea: area })];
        const first = open(rows, WHOLE);
        expect(first.fit.corner).toEqual({ minX: -500, minY: -400 });
        expect(first.after[0]).toEqual({ on: 'ground', auto: false, area });
        const dropped = open(rows, { ...WHOLE, minX: -2000, minY: -900 }, first.fit.corner, first.fit);
        expect(dropped.fit.corner).toBe(first.fit.corner);
        expect(dropped.after[0]).toEqual({ on: 'ground', auto: false, area });
    });
});
