import { describe, expect, it } from 'vitest';
import { WORLD_TOKENS, type WorldColors } from '../../../scene/themeTokens';
import { fitText } from './canvasTexture';
import { CARD_TEXTURE, cardBand, cardLines, cardTones, drawCard, drawDiorama } from './cardTexture';
import { paintRecorder } from './paintRecorder.testUtil';

const WORLD = Object.fromEntries(Object.keys(WORLD_TOKENS).map((tone) => [tone, `tone:${tone}`])) as WorldColors;
const TONES = cardTones({ bg: 'face', text: 'ink', muted: 'muted', border: 'frame', onAccent: 'on-band' }, 'band');

describe('the board card painter', () => {
    it('paints the face, a band in the card colour, the title and its lines, and a frame', () => {
        const ctx = paintRecorder();
        drawCard(ctx, CARD_TEXTURE.width, CARD_TEXTURE.height, { title: 'Order discounts', tag: 'PRD', lines: ['A percent off', 'Whole cents'] }, TONES);
        expect(ctx.calls[0]).toMatchObject({ op: 'fillRect', style: 'face', rect: [0, 0, 512, 340] });
        expect(ctx.calls[1]).toMatchObject({ op: 'fillRect', style: 'band' });
        expect(ctx.texts()).toEqual(['PRD', 'Order discounts', 'A percent off', 'Whole cents']);
        expect(ctx.calls.find((c) => c.text === 'Order discounts')!.style).toBe('ink');
        expect(ctx.calls.find((c) => c.text === 'A percent off')!.style).toBe('muted');
        expect(ctx.calls.at(-1)).toMatchObject({ op: 'strokeRect', style: 'frame' });
    });

    it('draws no band word without a tag and at most five lines', () => {
        const ctx = paintRecorder();
        drawCard(ctx, 512, 340, { title: 'T', lines: ['1', '2', '3', '4', '5', '6', '7'] }, TONES);
        expect(ctx.texts()).toEqual(['T', '1', '2', '3', '4', '5']);
    });

    it('splits a detail into lines and drops the blanks', () => {
        expect(cardLines('a\n\n  b \r\nc')).toEqual(['a', 'b', 'c']);
        expect(cardLines(undefined)).toEqual([]);
    });

    it('colours each card band from the palette the design gives card kinds, by board order', () => {
        expect(cardBand(0, WORLD)).toBe('tone:agent1');
        expect(cardBand(1, WORLD)).toBe('tone:agent2');
    });

    it('paints the diorama: the table face and one block per card, at most six', () => {
        const ctx = paintRecorder();
        drawDiorama(ctx, 256, 160, ['a', 'b', 'c', 'd', 'e', 'f', 'g'], 'table');
        expect(ctx.calls.map((c) => c.style)).toEqual(['table', 'a', 'b', 'c', 'd', 'e', 'f']);
    });

    it('cuts text that does not fit with an ellipsis', () => {
        const ctx = paintRecorder();
        expect(fitText(ctx, 'short', 100)).toBe('short');
        expect(fitText(ctx, 'a very long title', 60)).toBe('a ver…');
        expect(fitText(ctx, 'abc', 5)).toBe('');
    });
});
