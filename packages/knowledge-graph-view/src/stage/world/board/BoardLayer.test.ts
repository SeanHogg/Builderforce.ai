import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, vi } from 'vitest';
import { KG_TOKENS, WORLD_TOKENS, type ThemeColors, type WorldColors } from '../../../scene/themeTokens';
import type { AgentWorldRow } from '../../../viewSpec/agentWorldTypes';
import { readHandleTag } from '../../interaction/affordances';
import { boardBands, boardPad, cardSlots } from './boardLayout';
import { boardScene } from './BoardLayer';
import { cardTones } from './cardTexture';

const HERE = dirname(fileURLToPath(import.meta.url));
const colors = Object.fromEntries(Object.keys(KG_TOKENS).map((tone) => [tone, `kg:${tone}`])) as ThemeColors;
const world = Object.fromEntries(Object.keys(WORLD_TOKENS).map((tone) => [tone, `tone:${tone}`])) as WorldColors;

const graph: AgentWorldRow = { id: 'canvas:graph', title: 'Board', landmark: 'board' };
const ideas: AgentWorldRow = { id: 'canvas:ideas', title: 'Ideas', landmark: 'board' };
const note: AgentWorldRow = { id: 'object:note', title: 'Launch checklist', landmark: 'card', detail: 'Ship it\n\nTell people' };
const prd: AgentWorldRow = { id: 'object:prd', title: 'Order discounts', landmark: 'card' };

describe('the board layer', () => {
    it('regression: the layer tags the pad for every board row and each card for its own row', () => {
        const placeAction = vi.fn();
        const scene = boardScene({ places: [graph, note, ideas, prd], placeAction }, [note, prd], colors, world);
        const pad = readHandleTag(scene.padTag)!;
        expect(pad.key).toBe('canvas:graph');
        expect(pad.name).toBe('Board · Ideas');
        expect(pad.alsoOpens).toEqual([{ id: 'canvas:ideas', name: 'Ideas' }]);
        expect(scene.cards.map((card) => readHandleTag(card.tag)?.key)).toEqual(['object:note', 'object:prd']);
        expect(scene.cards.map((card) => readHandleTag(card.tag)?.name)).toEqual(['Launch checklist', 'Order discounts']);
    });

    it('derives each card\'s slot, words and banded tones, and lays the pad under them', () => {
        const scene = boardScene({ places: [graph, note, prd] }, [note, prd], colors, world);
        const bands = boardBands(2, colors, world);
        expect(scene.pad).toEqual(boardPad(2));
        expect(scene.cards.map((card) => card.slot)).toEqual(cardSlots(2));
        expect(scene.cards[0]).toMatchObject({ key: 'object:note', title: 'Launch checklist', lines: ['Ship it', 'Tell people'] });
        expect(scene.cards[1]!.lines).toEqual([]);
        expect(scene.cards.map((card) => card.tones)).toEqual(bands.map((band) => cardTones(colors, band)));
    });

    it('draws the pad for its board rows with no card, and no pad or tag with neither', () => {
        const alone = boardScene({ places: [graph] }, [], colors, null);
        expect(alone.pad).toEqual(boardPad(1));
        expect(readHandleTag(alone.padTag)?.key).toBe('canvas:graph');
        const none = boardScene({ places: [] }, [], colors, null);
        expect(none.pad).toBeNull();
        expect(none.padTag).toBeUndefined();
        expect(boardScene({ places: [note] }, [note], colors, null).cards[0]!.tones.band).toBe(colors.accent);
    });

    it('regression: the board visuals read no context, store or place handle and draw no caption of their own', () => {
        for (const file of ['BoardPad.tsx', 'BoardCard.tsx']) {
            const source = readFileSync(join(HERE, file), 'utf8');
            expect(source, file).not.toMatch(/useContext|usePlaceLayer|siteContext|worldActivity|placeHandle|placeRegistry|AgentWorldRow|@react-three\/drei|<Html/);
        }
    });
});
