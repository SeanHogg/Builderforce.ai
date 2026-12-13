import { describe, expect, it } from 'vitest';
import { fileNameOf } from './graphModel';
import { StageBus } from './stage/anchor/stageBus';

describe('fileNameOf', () => {
    it('regression: is the one file-name reader of a ref (the last path segment, the ref itself when it has no path)', () => {
        expect(fileNameOf('src:r::api/big.ts')).toBe('big.ts');
        expect(fileNameOf('plain')).toBe('plain');
    });
});

describe('StageBus slot moves', () => {
    it('regression: hover and reading tell only their own listeners, and only on a change', () => {
        const bus = new StageBus();
        const hovered: number[] = [], read: number[] = [];
        bus.onHover((s) => hovered.push(s));
        bus.onReading((s) => read.push(s));
        bus.setHover(2); bus.setHover(2); bus.setReading(5); bus.setReading(5); bus.setHover(-1);
        expect(hovered).toEqual([2, -1]);
        expect(read).toEqual([5]);
        expect(bus.hover).toBe(-1);
        expect(bus.reading).toBe(5);
    });
});
