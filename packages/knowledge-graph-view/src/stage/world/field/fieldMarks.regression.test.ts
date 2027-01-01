/** What a hidden object and a written mark look like on the ground. */
import { describe, expect, it } from 'vitest';
import type { AgentWorldLandmark } from '../../../viewSpec/agentWorldTypes';
import type { WorldObjectPlacement } from '../../../viewSpec/worldEditing';
import { paintRecorder } from '../board/paintRecorder.testUtil';
import { FAINT, faintly, veilsOf } from './faint';
import { fieldObjects } from './fieldObjects';
import { isWords, paintWords, wordsPicture, type WordsMark } from './inkWords';

const row = (id: string, landmark: AgentWorldLandmark, over: Partial<WorldObjectPlacement> = {}) => ({ id, title: id, landmark, object: { x: 10, z: 20, width: 4, depth: 3, ...over } });

describe('a hidden object on show', () => {
    it('regression: is drawn faint: a flat thing itself, and a card or a kiosk under a veil', () => {
        expect(faintly({ hidden: true }, 0.5)).toBeCloseTo(0.5 * FAINT);
        expect(faintly({}, 0.5)).toBe(0.5);
        const veils = veilsOf(fieldObjects([row('a', 'card', { hidden: true }), row('b', 'card'), row('c', 'app', { hidden: true }), row('d', 'frame', { hidden: true }), row('e', 'ink', { hidden: true })]));
        expect(veils.map(({ id }) => id)).toEqual(['a', 'c']);
        expect(veils[0]!.at[0]).toBe(10);
        expect(veils[0]!.size[0]).toBeGreaterThan(4);
    });
});

describe('a written mark', () => {
    const mark: WordsMark = { points: [{ x: 1, z: 2 }], colour: 'rgb(1, 2, 3)', width: 0.1, opacity: 1, text: { words: 'Ship it', height: 2 } };

    it('regression: lies on the ground from where it was written, its letters standing on that line', () => {
        const ctx = paintRecorder();
        const { at, size, letter } = wordsPicture(mark, ctx);
        expect(at.x - size.width / 2).toBeCloseTo(1);
        // The line the letters stand on is one letter down from the picture's top.
        expect(at.z - size.depth / 2 + mark.text.height).toBeCloseTo(2);
        paintWords(ctx, mark.text.words, letter);
        expect(ctx.texts()).toEqual(['Ship it']);
    });

    it('makes no picture wider than a texture may be, and keeps its size on the ground', () => {
        const long: WordsMark = { ...mark, text: { words: 'x'.repeat(500), height: 2 } };
        const short = wordsPicture(mark, paintRecorder()), wide = wordsPicture(long, paintRecorder());
        expect(wide.width).toBeLessThanOrEqual(2048);
        expect(wide.size.depth).toBe(short.size.depth);
        expect(wide.size.width / short.size.width).toBeCloseTo(500 / 7);
    });

    it('is told from a line', () => {
        expect(isWords(mark)).toBe(true);
        expect(isWords({ points: mark.points, colour: mark.colour, width: 1, opacity: 1 })).toBe(false);
    });
});
