// @vitest-environment jsdom
/** regression: another city on the World's ground flew the camera to its own home, away from the session that was being entered. */
import { renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { Placement } from '../kit/types';
import { useStageRig, type PanZoom } from './useStageRig';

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

it('regression: the camera stays where it is when parts of the same city are moved, and Fit goes to the city as it is now', () => {
    const moved = (moves: string, x: number, name = 'one') => { const placed = city(name, x); return { ...placed, cacheKey: `${placed.cacheKey}|0${moves}` }; };
    const { result, rerender } = renderHook(({ placement }) => useStageRig({
        placement, width: 800, height: 600, reducedMotion: true, box: { current: null }, onSettle: () => {}, zoomStepFields: [2], subject: 'city', usePanZoom: () => {},
        viewKeyOf: (key) => key.replace(/\|m:\w+$/, ''),
    }), { initialProps: { placement: moved('', 100) } });
    const at = () => result.current.currentOrbit.tx;
    // Moved, moved again, and taken back.
    for (const [moves, x] of [['|m:a', 300], ['|m:b', 500], ['', 200]] as const) {
        rerender({ placement: moved(moves, x) });
        expect(at()).toBe(100);
    }
    result.current.fit(0, 0);
    expect(at()).toBe(200);
    // Another view is gone to, whatever was moved with it.
    rerender({ placement: moved('|m:c', 400, 'inside') });
    expect(at()).toBe(400);
});

describe('a layout that is read after the city was drawn', () => {
    const laid = (moves: string, x: number) => ({ ...city('one', x), cacheKey: `one|world${moves}` });
    const drawn = (mayReframe = true) => {
        let panZoom: PanZoom | undefined;
        const view = renderHook(({ placement, may }) => useStageRig({
            placement, width: 800, height: 600, reducedMotion: false, box: { current: null }, onSettle: () => {}, zoomStepFields: [], subject: 'city',
            viewKeyOf: (key) => key.replace(/\|m:\w+$/, ''), mayReframe: may, usePanZoom: (given) => { panZoom = given; },
        }), { initialProps: { placement: laid('', 100), may: mayReframe } });
        return {
            rig: view.result.current, at: () => view.result.current.currentOrbit.tx, fit: () => panZoom!.reset(),
            lay: (moves: string, x: number, may = true) => view.rerender({ placement: laid(moves, x), may }),
        };
    };

    it('regression: is framed as if it had been there from the start, at once, and so is the next one', () => {
        const { rig, at, lay } = drawn(), { distance, pitch, yaw } = rig.currentOrbit;
        for (const [moves, x] of [['|m:a', 300], ['|m:b', 500]] as const) {
            lay(moves, x);
            expect(at()).toBe(x);
            expect(rig.tweening).toBe(false);
            expect(rig.currentOrbit).toMatchObject({ distance, pitch, yaw });
        }
    });

    it.each<[string, (on: ReturnType<typeof drawn>) => void]>([
        ['a pan', ({ rig }) => rig.groundPanBy(40, 0)], ['a zoom', ({ rig }) => rig.zoomBy(2)], ['a turn', ({ rig }) => rig.orbitBy(30, 0)],
        ['a flight', ({ rig }) => rig.flyTo(7, 7, 1, 0, 0)], ['a Fit', ({ fit }) => fit()], ['a pan and a Fit', ({ rig, fit }) => { rig.groundPanBy(40, 0); fit(); }],
    ])('regression: after %s the camera stays where it is', (_what, use) => {
        const on = drawn();
        use(on);
        const { tx, yaw, distance } = on.rig.currentOrbit;
        on.lay('|m:a', 300);
        expect(on.rig.currentOrbit).toMatchObject({ tx, yaw, distance });
    });

    it('regression: one the person makes leaves an untouched camera alone, also when it is drawn after they are done', () => {
        const { at, lay } = drawn();
        lay('', 100, false);
        lay('|m:a', 300, false);
        expect(at()).toBe(100);
        lay('|m:b', 500, true);
        expect(at()).toBe(100);
    });
});

it('a new home of the same city, and every new home where no ground is shared, is gone to', () => {
    const same = stageOf('one');
    same.rerender({ placement: city('one', 300), on: 'one' });
    expect(same.result.current.currentOrbit.tx).toBe(300);
    const none = stageOf(undefined);
    none.rerender({ placement: city('two', 300), on: undefined });
    expect(none.result.current.currentOrbit.tx).toBe(300);
});
