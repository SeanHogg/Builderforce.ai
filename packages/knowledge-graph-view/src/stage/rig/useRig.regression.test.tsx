// @vitest-environment jsdom
/** regression: the city's camera and the workspace's own layout, which can be read after the city was drawn. */
import type { ReactNode } from 'react';
import { renderHook } from '@testing-library/react';
import { expect, it } from 'vitest';
import type { Placement } from '../types';
import { buildTool } from '../world/build/buildHand.test-util';
import { WorkspaceSiteContext, type WorkspaceSiteValue } from '../world/hq/siteContext';
import { useRig } from './useRig';

const city = (moves: string, x: number) => ({
    cacheKey: `1|world|||||0|rest|none|none|0|${moves}`,
    bounds: { min: [0, 0, 0], max: [x, 10, 100] },
    rig: {
        frame: 'fill',
        home: { position: [0, 0, 0], target: [x, 0, 0], up: [0, 1, 0] },
        depth: { tilt: [5, 89], orbit: true },
        view: { yaw: 0, pitch: 40, distance: 900, fov: 40 },
    },
}) as unknown as Placement;

it.each([['off', false, 300], ['on', true, 100]] as const)('regression: with Build %s, the city laid out otherwise finds an untouched camera at the right place', (_state, building, at) => {
    const site = { places: [], openPlace: () => {}, pickPlace: () => {}, build: { tool: building ? buildTool() : null } } as unknown as WorkspaceSiteValue;
    const wrapper = ({ children }: { children: ReactNode }) => <WorkspaceSiteContext.Provider value={site}>{children}</WorkspaceSiteContext.Provider>;
    const box = { current: null }, settle = () => {};
    const { result, rerender } = renderHook(({ placement }) => useRig(placement, 800, 600, false, box, settle, undefined, 'city'), { wrapper, initialProps: { placement: city('', 100) } });
    expect(result.current.currentOrbit.tx).toBe(100);
    rerender({ placement: city('|m:a', 300) });
    expect(result.current.currentOrbit.tx).toBe(at);
});
