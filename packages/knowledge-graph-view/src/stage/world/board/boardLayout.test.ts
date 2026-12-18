import { describe, expect, it } from 'vitest';
import { WORLD_TOKENS, type WorldColors } from '../../../scene/themeTokens';
import { BOARD, boardBands, boardPad, boardPadFor, cardSlots } from './boardLayout';
import { cardBand } from './cardTexture';

const WORLD = Object.fromEntries(Object.keys(WORLD_TOKENS).map((tone) => [tone, `tone:${tone}`])) as WorldColors;

describe('the board layout', () => {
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

    it('bands each card in the world\'s site colours in turn, the theme accent before the world tones are read', () => {
        const bands = boardBands(3, { accent: 'accent' }, WORLD);
        expect(bands).toEqual([0, 1, 2].map((i) => cardBand(i, WORLD)));
        expect(bands.every((band) => band.startsWith('tone:'))).toBe(true);
        expect(boardBands(2, { accent: 'accent' }, null)).toEqual(['accent', 'accent']);
        expect(boardBands(0, { accent: 'accent' }, WORLD)).toEqual([]);
    });

    it('regression: one board-pad rule: a board row lays the pad with no card, cards alone lay it, neither lays none', () => {
        expect(boardPadFor(1, 0)).toEqual(boardPad(1));
        expect(boardPadFor(2, 5)).toEqual(boardPad(5));
        expect(boardPadFor(0, 4)).toEqual(boardPad(4));
        expect(boardPadFor(0, 0)).toBeNull();
    });
});
