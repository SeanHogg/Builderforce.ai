// @vitest-environment jsdom
/** The rail's compass and Flat label follow the camera while it moves (mockup syncNav), published only on whole-degree changes. */
import { renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import type { RigController } from '@builderforce/stage3d/kit';
import { U } from '../../compute/tasks/placement/levelGeometry';
import { WorldRigContext, type RigChrome } from '../../viewSpec/worldGraph';
import type { StageBus } from '../anchor/stageBus';
import type { Placement } from '../types';
import { rigFrameKey, useWorldRig, worldRigChrome } from './useWorldRig';

const city = { cacheKey: '1|world|', level: { level: 'world' } } as unknown as Placement;
const building = { cacheKey: '1|world|', level: { level: 'package' }, worldFloors: { buildingId: 'b1', floors: [] } } as unknown as Placement;
const rigOf = () => ({ distance: 40 * U, motionMs: 300, yaw: 0, flat: false, depth: 1, setCameraModel: vi.fn(), dollyTo: vi.fn(), zoomBy: vi.fn(), orbitBy: vi.fn() });
const asRig = (rig: ReturnType<typeof rigOf>) => rig as unknown as RigController;

function busOf() {
    const frames = new Set<() => void>();
    const bus = { onSettle: () => () => {}, onFrame: (fn: () => void) => { frames.add(fn); return () => frames.delete(fn); } } as unknown as StageBus;
    return { bus, frame: () => { for (const fn of frames) fn(); }, frames };
}

describe('rigFrameKey', () => {
    it('changes on a whole degree or a flat / 3D crossing, never on a fraction', () => {
        const base = { yaw: 10.2, flat: false, depth: 1 };
        expect(rigFrameKey({ ...base, yaw: 10.4 })).toBe(rigFrameKey(base));
        expect(rigFrameKey({ ...base, yaw: 11.1 })).not.toBe(rigFrameKey(base));
        expect(rigFrameKey({ ...base, depth: 0.1 })).not.toBe(rigFrameKey(base));
        expect(rigFrameKey({ ...base, flat: true })).toBe(rigFrameKey({ ...base, depth: 0 }));
    });
});

describe('regression: the compass turns while the camera turns (it only moved when the view settled)', () => {
    it('republishes on frames whose heading crossed a degree, and not otherwise', () => {
        const rig = rigOf();
        const publishRig = vi.fn<(data: RigChrome | null) => void>();
        const { bus, frame, frames } = busOf();
        const wrapper = ({ children }: { children: ReactNode }) => <WorldRigContext.Provider value={publishRig}>{children}</WorldRigContext.Provider>;
        const { unmount } = renderHook(() => useWorldRig({ rig: asRig(rig), placement: city, panZoom: { reset: vi.fn() }, settle: () => {}, bus }), { wrapper });
        const published = () => publishRig.mock.calls.length;
        const first = published();
        rig.yaw = 0.3;
        frame();
        expect(published()).toBe(first);
        rig.yaw = 25;
        frame();
        expect(published()).toBe(first + 1);
        expect(publishRig.mock.calls.at(-1)![0]!.heading).toBe(25);
        unmount();
        expect(frames.size).toBe(0);
        expect(publishRig).toHaveBeenLastCalledWith(null);
    });

    it('regression: a stage outside the knowledge view (the empty lot) publishes through the shell\'s rig context', () => {
        const publishRig = vi.fn<(data: RigChrome | null) => void>();
        const wrapper = ({ children }: { children: ReactNode }) => <WorldRigContext.Provider value={publishRig}>{children}</WorldRigContext.Provider>;
        renderHook(() => useWorldRig({ rig: asRig(rigOf()), placement: city, panZoom: { reset: vi.fn() }, settle: () => {}, bus: busOf().bus }), { wrapper });
        expect(publishRig.mock.calls.at(-1)![0]!.nav).toBeTypeOf('function');
    });
});

describe('regression: the chrome says when the camera is inside a building', () => {
    it('marks the interior so the rail\'s − can leave it', () => {
        expect(worldRigChrome(asRig(rigOf()), true, { reset: vi.fn() }, () => {}, true).interior).toBe(true);
        expect(worldRigChrome(asRig(rigOf()), true, { reset: vi.fn() }, () => {}).interior).toBeUndefined();
        const publishRig = vi.fn<(data: RigChrome | null) => void>();
        const wrapper = ({ children }: { children: ReactNode }) => <WorldRigContext.Provider value={publishRig}>{children}</WorldRigContext.Provider>;
        renderHook(() => useWorldRig({ rig: asRig(rigOf()), placement: building, panZoom: { reset: vi.fn() }, settle: () => {}, bus: busOf().bus }), { wrapper });
        expect(publishRig.mock.calls.at(-1)![0]!.interior).toBe(true);
    });
});
