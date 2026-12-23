// @vitest-environment jsdom
/** The compass turns with the camera without re-rendering the shell: the heading has its own store, read only by the compass. */
import { act, render, renderHook, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import type { RigController } from '@builderforce/stage3d/kit';
import { U } from '../compute/tasks/placement/levelGeometry';
import type { StageBus } from '../stage/anchor/stageBus';
import type { Placement } from '../stage/types';
import { railSideOf, rigFrameKey, useWorldRig } from '../stage/world/useWorldRig';
import { AGENT_WORLD_COPY_EN as copy } from './agentWorldCopy';
import { WorldRigContext, type RigChrome } from './worldGraph';
import { createHeadingStore, WorldHeadingContext } from './worldHeading';
import { WorldNavRail } from './WorldNavRail';

const city = { cacheKey: '1|world|', level: { level: 'world' } } as unknown as Placement;
const rigOf = () => ({ distance: 40 * U, motionMs: 300, yaw: 0, flat: false, depth: 1, setCameraModel: vi.fn(), dollyTo: vi.fn(), zoomBy: vi.fn(), orbitBy: vi.fn() });

function busOf() {
    const frames = new Set<() => void>();
    const bus = { onSettle: () => () => {}, onFrame: (fn: () => void) => { frames.add(fn); return () => frames.delete(fn); } } as unknown as StageBus;
    return { bus, frame: () => { for (const fn of frames) fn(); } };
}

describe('createHeadingStore', () => {
    it('holds whole degrees and notifies only on a change', () => {
        const store = createHeadingStore();
        const listener = vi.fn();
        store.subscribe(listener);
        expect(store.get()).toBeNull();
        store.set(10.2);
        store.set(9.8);
        expect(store.get()).toBe(10);
        expect(listener).toHaveBeenCalledTimes(1);
        store.set(11);
        expect(listener).toHaveBeenCalledTimes(2);
    });

    it('railSideOf reads the flat / 3D side of a frame key', () => {
        expect(railSideOf(rigFrameKey({ yaw: 5, flat: false, depth: 1 }))).toBe(railSideOf(rigFrameKey({ yaw: 90, flat: false, depth: 1 })));
        expect(railSideOf(rigFrameKey({ yaw: 5, flat: true, depth: 1 }))).not.toBe(railSideOf(rigFrameKey({ yaw: 5, flat: false, depth: 1 })));
    });
});

describe('regression: a turning camera does not re-render the shell (the compass republished the whole rig every degree)', () => {
    it('in the shell a heading frame writes the store and publishes nothing; a flat crossing still publishes', () => {
        const rig = rigOf(), store = createHeadingStore();
        const publishRig = vi.fn<(data: RigChrome | null) => void>();
        const { bus, frame } = busOf();
        const wrapper = ({ children }: { children: ReactNode }) => <WorldHeadingContext.Provider value={store}>
            <WorldRigContext.Provider value={publishRig}>{children}</WorldRigContext.Provider></WorldHeadingContext.Provider>;
        renderHook(() => useWorldRig({ rig: rig as unknown as RigController, placement: city, panZoom: { reset: vi.fn() }, settle: () => {}, bus }), { wrapper });
        const first = publishRig.mock.calls.length;
        rig.yaw = 42;
        frame();
        expect(publishRig.mock.calls.length).toBe(first);
        expect(store.get()).toBe(42);
        rig.depth = 0;
        frame();
        expect(publishRig.mock.calls.length).toBe(first + 1);
    });

    it('regression: a stage that leaves resets the compass to north (it kept the last stage\'s heading)', () => {
        const rig = rigOf(), store = createHeadingStore();
        const publishRig = vi.fn<(data: RigChrome | null) => void>();
        const { bus, frame } = busOf();
        const wrapper = ({ children }: { children: ReactNode }) => <WorldHeadingContext.Provider value={store}>
            <WorldRigContext.Provider value={publishRig}>{children}</WorldRigContext.Provider></WorldHeadingContext.Provider>;
        const { unmount } = renderHook(() => useWorldRig({ rig: rig as unknown as RigController, placement: city, panZoom: { reset: vi.fn() }, settle: () => {}, bus }), { wrapper });
        rig.yaw = 120;
        frame();
        expect(store.get()).toBe(120);
        unmount();
        expect(store.get()).toBe(0);
        expect(publishRig).toHaveBeenLastCalledWith(null);
    });

    it('the compass follows the store while the component holding the rail does not re-render', () => {
        const store = createHeadingStore();
        let renders = 0;
        const rig: RigChrome = { nav: vi.fn(), heading: 0, depth: 1 };
        function Shell() {
            renders++;
            return <WorldNavRail copy={copy} rig={rig} flat={false} onFlat={vi.fn()} onHelp={undefined} />;
        }
        render(<WorldHeadingContext.Provider value={store}><Shell /></WorldHeadingContext.Provider>);
        const compass = () => screen.getByTestId('agent-world-zoomrail').querySelector('.aw-zoomrail__compass')!;
        expect(compass().getAttribute('data-heading')).toBe('0');
        const before = renders;
        act(() => store.set(73));
        expect(compass().getAttribute('data-heading')).toBe('73');
        expect(renders).toBe(before);
    });

    it('outside the shell (no store) the compass reads the published heading', () => {
        render(<WorldNavRail copy={copy} rig={{ nav: vi.fn(), heading: 15, depth: 1 }} flat={false} onFlat={vi.fn()} onHelp={undefined} />);
        expect(screen.getByTestId('agent-world-zoomrail').querySelector('.aw-zoomrail__compass')!.getAttribute('data-heading')).toBe('15');
    });
});
