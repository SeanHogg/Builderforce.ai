// @vitest-environment jsdom
/** regression: the scenery was laid out in the same task as the island. The island stands first, and is not made again for it. */
import { cleanup, render } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { WORLD_TOKENS, type WorldColors } from '../../../scene/themeColors';
import { BuiltContext, GROUND_STEP, SCENERY_STEP, TOWN_STEP } from '../buildSteps';
import type { WorldLayerProps } from '../worldLayers';

vi.mock('../solids/InstancedSolids', () => ({ InstancedSolids: ({ name }: { name: string }) => <i data-testid={name} /> }));
vi.mock('../construction/dashed', async (original) => ({ ...await original<typeof import('../construction/dashed')>(), useLineSet: () => null }));

const { TerrainLayer } = await import('./TerrainLayer');
afterEach(cleanup);

it('regression: the island stands from the first step, the scenery from its own', () => {
    const world = Object.fromEntries(Object.keys(WORLD_TOKENS).map((tone) => [tone, '#336699'])) as WorldColors;
    const props = { world, colors: {}, crowd: null, reducedMotion: true, shadows: false } as unknown as WorldLayerProps;
    const at = (step: number) => <BuiltContext.Provider value={{ mounted: step, shown: step }}><TerrainLayer {...props} /></BuiltContext.Provider>;
    const { container, queryByTestId, rerender } = render(at(GROUND_STEP));
    const ground = container.querySelector('[name="world-ground"]');
    expect(ground).not.toBeNull();
    for (const step of [GROUND_STEP, TOWN_STEP]) {
        rerender(at(step));
        expect([queryByTestId('world-scenery'), queryByTestId('world-decorations')]).toEqual([null, null]);
    }
    rerender(at(SCENERY_STEP));
    expect(queryByTestId('world-scenery')).not.toBeNull();
    expect(queryByTestId('world-decorations')).not.toBeNull();
    expect(container.querySelector('[name="world-ground"]')).toBe(ground);
});
