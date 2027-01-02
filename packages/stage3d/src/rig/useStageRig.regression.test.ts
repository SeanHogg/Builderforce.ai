// @vitest-environment jsdom
/** regression: another city on the World's ground flew the camera to its own home, away from the session that was being entered. */
import { renderHook } from '@testing-library/react';
import { expect, it } from 'vitest';
import type { Placement } from '../kit/types';
import { useStageRig } from './useStageRig';

/** A placement as the rig reads it: its key, its extent and the home to fit. */
const city = (name: string, x: number) => ({
    cacheKey: `${name}|world`,
    bounds: { min: [0, 0, 0], max: [x, 10, 100] },
    rig: {
        frame: 'fill',
        home: { position: [0, 0, 0], target: [x, 0, 0], up: [0, 1, 0] },
        depth: { tilt: [5, 89], orbit: true },
        view: { yaw: 0, pitch: 40, distance: 900, fov: 40 },
    },
}) as unknown as Placement;

const stageOf = (subject: string | undefined) => renderHook(({ placement, on }) => useStageRig({
    placement, width: 800, height: 600, reducedMotion: true, box: { current: null }, onSettle: () => {}, zoomStepFields: [], subject: on, usePanZoom: () => {},
}), { initialProps: { placement: city('one', 100), on: subject } });

it('regression: the camera stays where it is when another city stands on the same ground, and Fit goes to that one', () => {
    const { result, rerender } = stageOf('one');
    expect(result.current.currentOrbit.tx).toBe(100);
    rerender({ placement: city('two', 300), on: 'two' });
    expect(result.current.currentOrbit.tx).toBe(100);
    result.current.fit(0, 0);
    expect(result.current.currentOrbit.tx).toBe(300);
});

it('a new home of the same city, and every new home where no ground is shared, is gone to', () => {
    const same = stageOf('one');
    same.rerender({ placement: city('one', 300), on: 'one' });
    expect(same.result.current.currentOrbit.tx).toBe(300);
    const none = stageOf(undefined);
    none.rerender({ placement: city('two', 300), on: undefined });
    expect(none.result.current.currentOrbit.tx).toBe(300);
});
