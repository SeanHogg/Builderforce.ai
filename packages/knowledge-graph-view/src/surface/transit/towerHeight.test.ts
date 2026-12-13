/** The tower's pure geometry: height from the size level, fill from coverage, the shell, label box, pins, depth order. */
import { describe, expect, it } from 'vitest';
import type { StationStyle } from '../overlays';
import { byDepth, towerBox, towerGeometry, towerHeight, towerPinY } from './towerHeight';

const style: StationStyle = { tone: 'sev3', size: 5 + 3 * 2, ring: null, pulse: false, outline: false };
const at = { x: 50, y: 100 };

describe('tower geometry', () => {
    it('stands 14 + 16 per level tall, from level 1 to 5, and a middling tower when the channel has no reading', () => {
        expect(towerHeight(5 + 1 * 2)).toBe(30);
        expect(towerHeight(5 + 3 * 2)).toBe(62);
        expect(towerHeight(5 + 5 * 2)).toBe(94);
        expect(towerHeight(8)).toBe(46);
    });

    it('reads the station\'s complexity level for a neutral tower, and ignores it once the size channel has a reading', () => {
        expect(towerHeight(8, 5)).toBe(94);
        expect(towerHeight(8, 1)).toBe(30);
        expect(towerHeight(5 + 1 * 2, 5)).toBe(30);
        expect(towerGeometry(at, { ...style, size: 8 }, 4).height).toBe(78);
        expect(towerPinY(at, { ...style, size: 8 }, 4)).toBe(towerGeometry(at, { ...style, size: 8 }, 4).top - 12);
    });

    it('takes the space from the top ellipse to the shadow\'s foot, as wide as the shadow', () => {
        expect(towerBox(at, style)).toEqual({ x: 38, y: 106 - 62 - 4, w: 24, h: 62 + 4 + 5 });
        const tall = towerBox(at, { ...style, size: 5 + 5 * 2 });
        expect(tall.h).toBeGreaterThan(towerBox(at, style).h);
        expect(tall.y + tall.h).toBe(towerBox(at, style).y + towerBox(at, style).h);
    });

    it('puts the foot 6 below the station, the top a height above it, and the fill height at the ring fraction', () => {
        const g = towerGeometry(at, { ...style, ring: { frac: 0.5, tone: 'agrees' } });
        expect(g.base).toEqual({ x: 50, y: 106 });
        expect(g.top).toBe(106 - 62);
        expect(g.fillHeight).toBe(31);
        expect(g.fillTop).toBe(106 - 31);
        expect(g.shell).toBe(false);
        expect(towerGeometry(at, style).fillHeight).toBe(0);
    });

    it('is a shell only for MEASURED zero coverage: no data is no shell, and a zero that is not coverage (or merely red) is none either', () => {
        expect(towerGeometry(at, { ...style, ring: { frac: 0, tone: 'violation', zeroCoverage: true } }).shell).toBe(true);
        expect(towerGeometry(at, { ...style, ring: null }).shell).toBe(false);
        expect(towerGeometry(at, { ...style, ring: { frac: 0, tone: 'accent' } }).shell).toBe(false);
        expect(towerGeometry(at, { ...style, ring: { frac: 0, tone: 'violation' } }).shell).toBe(false);
        expect(towerGeometry(at, { ...style, ring: { frac: 0.4, tone: 'cycle' } }).shell).toBe(false);
    });

    it('places a pin 12 above the tower top', () => {
        expect(towerPinY(at, style)).toBe(towerGeometry(at, style).top - 12);
    });

    it('sorts nearer (lower) stations after farther ones', () => {
        const pos = new Map([['a', { x: 0, y: 300 }], ['b', { x: 0, y: 100 }], ['c', { x: 0, y: 200 }]]);
        expect(byDepth([{ id: 'a' }, { id: 'b' }, { id: 'c' }], pos).map((s) => s.id)).toEqual(['b', 'c', 'a']);
    });
});
