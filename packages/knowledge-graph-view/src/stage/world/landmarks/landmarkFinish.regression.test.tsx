// @vitest-environment jsdom
/** regression: the landmarks round the HQ are built of finished parts on a lit slab, and still show who is at work there. */
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ComponentType } from 'react';
import { KG_TOKENS, WORLD_TOKENS, type ThemeColors, type WorldColors } from '../../../scene/themeColors';
import type { SolidsProps } from '../solids/InstancedSolids';
import { lights, slab } from './landmarkKit';
import { landmarkTones } from './landmarkTones';
import type { LandmarkProps } from './types';

const drawn = vi.hoisted(() => ({ solids: [] as unknown[], parts: [] as { surface?: { emissiveIntensity?: number } }[] }));
vi.mock('../solids/MergedSolids', () => ({ MergedSolids: (props: unknown) => { drawn.solids.push(props); return null; } }));
vi.mock('../idleLoop', () => ({ useIdleLoop: () => undefined }));
vi.mock('../construction/dashed', async (original) => ({ ...await original<typeof import('../construction/dashed')>(), useLineSet: () => null }));
vi.mock('./parts', async (original) => ({
    ...await original<typeof import('./parts')>(),
    Part: (props: never) => { drawn.parts.push(props); return null; }, Repeat: (props: never) => { drawn.parts.push(props); return null; },
}));

const { PLACE_BUILDERS } = await import('./placeBuilders');

const colors = Object.fromEntries(Object.keys(KG_TOKENS).map((tone) => [tone, tone])) as ThemeColors;
const world = Object.fromEntries(Object.keys(WORLD_TOKENS).map((tone) => [tone, tone])) as WorldColors;
const tones = landmarkTones(colors, world);

/** What a landmark draws. */
function look(Builder: ComponentType<LandmarkProps>, busy = false) {
    drawn.solids.length = drawn.parts.length = 0;
    render(<Builder tones={tones} motion={false} busy={busy} />);
    return { solids: (drawn.solids as SolidsProps<keyof typeof tones>[]).flatMap(({ solids }) => solids), glow: Math.max(0, ...drawn.parts.map(({ surface }) => surface?.emissiveIntensity ?? 0)) };
}
afterEach(cleanup);

const FINISHED = ['launch', 'files', 'social', 'model', 'scene', 'world3d', 'ads', 'ops', 'environments', 'office', 'testlab', 'workshop', 'depot', 'gateway', 'data', 'sources', 'game'] as const;

describe('the landmarks round the HQ', () => {
    it.each(FINISHED)('regression: %s has lit edges, is painted by the landmarks\' tones and stands on the ground', (kind) => {
        const { solids } = look(PLACE_BUILDERS[kind]);
        expect(solids.some(({ unlit }) => unlit)).toBe(true);
        for (const { shape, tone, y, w, h, d } of solids) {
            expect(Object.hasOwn(tones, tone), tone).toBe(true);
            // A ring's `y` is its foot before it is laid flat.
            if (shape !== 'ring') expect(y).toBeGreaterThanOrEqual(0);
            expect(Math.min(w, h, d)).toBeGreaterThan(0);
        }
    });

    it.each(['files', 'social', 'ads', 'environments'] as const)('regression: %s still shines brighter while an agent is there', (kind) => {
        expect(look(PLACE_BUILDERS[kind], true).glow).toBeGreaterThan(look(PLACE_BUILDERS[kind]).glow);
    });
});

describe('the landmarks\' kit', () => {
    it('a slab is as high as it says: a dark foot, a rim of light, and the ground\'s own colour on top', () => {
        const [foot, rim, top] = slab('blue', 5, 4, 0.2);
        expect([foot!.y, rim!.unlit, rim!.tone, top!.tone]).toEqual([0, true, 'blue', 'pad']);
        expect(top!.y + top!.h).toBeCloseTo(0.2);
        expect(rim!.w).toBeGreaterThan(top!.w);
    });

    it('status lights end each row in the second colour', () => {
        const all = lights('!blue', '!green', 0, 0, 0, 3, 2);
        expect(all.map(({ tone }) => tone)).toEqual(['blue', 'blue', 'green', 'blue', 'blue', 'green']);
    });
});
