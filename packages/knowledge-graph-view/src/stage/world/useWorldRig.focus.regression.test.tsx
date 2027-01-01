// @vitest-environment jsdom
/** regression: the shell can fly the city's camera to a town's ground; inside a building there is no city ground to fly over. */
import { renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { expect, it, vi } from 'vitest';
import type { RigController } from '@builderforce/stage3d/kit';
import { U } from '../../compute/tasks/placement/levelGeometry';
import { WorldRigContext, type RigChrome } from '../../viewSpec/worldGraph';
import type { StageBus } from '../anchor/stageBus';
import type { Placement } from '../types';
import { useWorldRig } from './useWorldRig';

const city = { cacheKey: '1|world|', level: { level: 'world' } } as unknown as Placement;
const building = { cacheKey: '1|world|', level: { level: 'package' }, worldFloors: { buildingId: 'b1', floors: [] } } as unknown as Placement;
const layers = { cacheKey: '1|layers|', level: { level: 'world' } } as unknown as Placement;

function published(placement: Placement): RigChrome | null {
    const publishRig = vi.fn<(data: RigChrome | null) => void>();
    const rig = { distance: 40 * U, motionMs: 300, yaw: 0, flat: false, depth: 1, setCameraModel: vi.fn(), dollyTo: vi.fn(), zoomBy: vi.fn(), orbitBy: vi.fn() } as unknown as RigController;
    const bus = { onSettle: () => () => {} } as unknown as StageBus;
    const wrapper = ({ children }: { children: ReactNode }) => <WorldRigContext.Provider value={publishRig}>{children}</WorldRigContext.Provider>;
    renderHook(() => useWorldRig({ rig, placement, panZoom: { reset: vi.fn() }, settle: () => {}, bus }), { wrapper });
    return publishRig.mock.calls.at(-1)![0];
}

it('regression: a city publishes the flight to a stretch of its ground', () => {
    expect(published(city)!.focus).toBeTypeOf('function');
});

it('regression: a building and another camera publish none', () => {
    expect(published(building)!.focus).toBeUndefined();
    expect(published(layers)!.focus).toBeUndefined();
});
