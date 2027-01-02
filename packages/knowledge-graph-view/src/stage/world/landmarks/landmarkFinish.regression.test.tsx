// @vitest-environment jsdom
/** regression: the landmarks round the HQ are built of finished parts on a lit slab, and still show who is at work there. */
import { cleanup, render } from '@testing-library/react';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { ComponentType } from 'react';
import { KG_TOKENS, WORLD_TOKENS, type ThemeColors, type WorldColors } from '../../../scene/themeColors';
import type { SolidsProps } from '../solids/InstancedSolids';
import { boxRound, lights, slab } from './landmarkKit';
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
function look(Builder: ComponentType<LandmarkProps>, busy = false, more: Partial<LandmarkProps> = {}) {
    drawn.solids.length = drawn.parts.length = 0;
    render(<Builder tones={tones} motion={false} busy={busy} {...more} />);
    return { solids: (drawn.solids as SolidsProps<keyof typeof tones>[]).flatMap(({ solids }) => solids), glow: Math.max(0, ...drawn.parts.map(({ surface }) => surface?.emissiveIntensity ?? 0)) };
}
// With no WebGL root a group is an unknown tag: the gate turns its arm's group by this.
beforeAll(() => { Object.assign(HTMLElement.prototype, { rotation: { z: 0 } }); });
afterAll(() => { Reflect.deleteProperty(HTMLElement.prototype, 'rotation'); });
afterEach(cleanup);

const FINISHED = ['launch', 'files', 'social', 'model', 'scene', 'world3d', 'ads', 'ops', 'environments', 'office', 'testlab', 'workshop', 'depot', 'gateway', 'data', 'sources', 'game', 'gate', 'knowledge', 'outline', 'miro'] as const;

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

    it.each(['files', 'social', 'ads', 'environments', 'outline', 'miro'] as const)('regression: %s still shines brighter while an agent is there', (kind) => {
        expect(look(PLACE_BUILDERS[kind], true).glow).toBeGreaterThan(look(PLACE_BUILDERS[kind]).glow);
    });
});

describe('the city gate', () => {
    it('regression: a board closes the road while the map could not be loaded, and only then', () => {
        const parts = (siteStatus: NonNullable<LandmarkProps['siteStatus']>) => look(PLACE_BUILDERS.gate, false, { siteStatus }).solids.length;
        expect(parts('load-failed')).toBeGreaterThan(parts('ready'));
        expect(parts('error')).toBe(parts('load-failed'));
        expect(parts('idle')).toBe(parts('ready'));
    });
});

describe('the landmarks\' kit', () => {
    it('a box round a middle stands half its height under it', () => {
        expect(boxRound('blue', [2, 1, 3], [4, 5, 6], 0.1, 0.3)).toMatchObject({ x: 4, y: 4.5, z: 6, w: 2, h: 1, d: 3, round: 0.1, turn: 0.3 });
    });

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
