// @vitest-environment jsdom
/** What is picked pulses at the decorative pace: a pick never keeps the stage drawing without a rest. */
import { cleanup, renderHook } from '@testing-library/react';
import { Mesh, MeshBasicMaterial } from 'three';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { IDLE_FRAME_MS } from '../framePace';

const stage = vi.hoisted(() => ({
    invalidate: vi.fn(),
    frame: null as null | ((state: { clock: { elapsedTime: number } }) => void),
}));
vi.mock('@react-three/fiber', async (original) => ({
    ...(await original<Record<string, unknown>>()),
    useFrame: (callback: typeof stage.frame) => { stage.frame = callback; },
    useThree: (pick: (state: unknown) => unknown) => pick(stage),
}));

const { usePulse } = await import('./SelectionRing');

const ringMesh = (visible: boolean) => {
    const mesh = new Mesh(undefined, new MeshBasicMaterial());
    mesh.visible = visible;
    return mesh;
};
const draw = (elapsedTime: number) => stage.frame!({ clock: { elapsedTime } });

beforeEach(() => { vi.useFakeTimers(); stage.invalidate.mockClear(); });
afterEach(() => { cleanup(); vi.useRealTimers(); });

it('regression: a shown ring asks for its next frame after a rest, and once however often it is drawn', () => {
    const mesh = ringMesh(true);
    renderHook(() => usePulse([mesh], false));
    draw(0);
    draw(0.5);
    expect(stage.invalidate).not.toHaveBeenCalled();
    vi.advanceTimersByTime(IDLE_FRAME_MS);
    expect(stage.invalidate).toHaveBeenCalledTimes(1);
    expect((mesh.material as MeshBasicMaterial).opacity).toBeCloseTo(0.75 + 0.2 * Math.sin(1.5));
});

it.each([['no ring is shown', false, false], ['motion is reduced', true, true]])('asks for no frame while %s', (_when, visible, reducedMotion) => {
    renderHook(() => usePulse([ringMesh(visible)], reducedMotion));
    draw(0);
    vi.advanceTimersByTime(1000);
    expect(stage.invalidate).not.toHaveBeenCalled();
});
