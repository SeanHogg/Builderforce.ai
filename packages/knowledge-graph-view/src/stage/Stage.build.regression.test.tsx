// @vitest-environment jsdom
/** regression: the stage goes on drawing while its World is built, and says when it is whole (`data-stage-built-at`). */
import type { ReactNode } from 'react';
import { act, cleanup, render } from '@testing-library/react';
import { OrthographicCamera } from 'three';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { KG_TOKENS, WORLD_TOKENS, type ThemeColors } from '../scene/themeColors';
import { emptyLotScene } from './agents/emptyLotScene';
import { createNoopStage } from './renderer';
import type { Placement } from './types';

type Frame = { priority: number; run(state: unknown, delta: number): void };
const stage = vi.hoisted(() => ({ state: {} as Record<string, unknown>, frames: new Set<unknown>(), camera: null as unknown, tones: {} as Record<string, string> }));
/** The canvas without a graphics card: its frames are run by hand, in their order. */
vi.mock('@react-three/fiber', async (original) => {
    const { useEffect, useRef } = await import('react');
    return {
        ...(await original<Record<string, unknown>>()),
        useThree: (pick?: (state: unknown) => unknown) => (pick ? pick(stage.state) : stage.state),
        useFrame: (run: Frame['run'], priority = 0) => {
            const latest = useRef(run);
            latest.current = run;
            useEffect(() => {
                const frame: Frame = { priority, run: (state, delta) => latest.current(state, delta) };
                stage.frames.add(frame);
                return () => { stage.frames.delete(frame); };
            }, [priority]);
        },
    };
});
vi.mock('@builderforce/stage3d/stage', async (original) => ({
    ...(await original<Record<string, unknown>>()),
    StageViewport: ({ children }: { children: ReactNode }) => <div>{children}</div>,
    useRigFrame: () => ({ get current() { return { moving: false, pose: { target: [0, 0, 0] }, camera: stage.camera, error: null }; } }),
}));
vi.mock('../scene/themeColors', async (original) => ({ ...(await original<Record<string, unknown>>()), useWorldColors: () => stage.tones }));
vi.mock('./world/WorldLighting', async (original) => ({ ...(await original<Record<string, unknown>>()), WorldFog: () => null, WorldLighting: () => null }));
vi.mock('./world/worldLayers', () => {
    const layer = (id: string) => ({ id, scope: 'world', Component: () => <i data-testid={id} /> });
    const layers = [layer('terrain'), layer('towns')];
    return { WORLD_LAYERS: layers, layersFor: (world: boolean) => (world ? layers : []) };
});

const { Stage } = await import('./Stage');

const scene = emptyLotScene(), WORLD = scene.placement;
/** Inside a building: the same stage, and no World. */
const INSIDE: Placement = { ...WORLD, level: { ...WORLD.level!, level: 'layer' } };
const one = (tokens: object) => Object.fromEntries(Object.keys(tokens).map((tone) => [tone, '#59636f']));
const colors = one(KG_TOKENS) as ThemeColors;

let ready = true, lost = false;
const draws = vi.fn(), setSize = vi.fn(), compile = vi.fn((part: unknown) => new Set([part]));

function mount(placement: Placement) {
    const canvas = document.createElement('canvas'), renderer = Object.defineProperty(createNoopStage(), 'kind', { value: 'webgl' });
    Object.assign(stage.state, {
        camera: stage.camera, size: { width: 800, height: 500 }, setSize, invalidate: () => undefined, get: () => stage.state,
        // The groups of a step are in the document here, by the same name.
        scene: { fog: null, getObjectsByProperty: (_: string, name: string) => [...document.querySelectorAll(`[name="${name}"]`)] },
        gl: {
            domElement: canvas, debug: { onShaderError: null }, info: { render: { calls: 0 } }, render: draws, compile, getPixelRatio: () => 1,
            getContext: () => ({ isContextLost: () => lost }), properties: { get: () => ({ currentProgram: { isReady: () => ready } }) },
        },
    });
    const view = (at: Placement, width = 800) => <Stage emptyLot renderer={renderer} marks={scene.model.marks} placement={at} paint={null} colors={colors}
        width={width} height={500} reducedMotion selected={null} onSelect={() => undefined} />;
    const { rerender, unmount } = render(view(placement));
    /** One frame of the canvas; whether the stage drew in it. */
    const frame = () => {
        draws.mockClear();
        act(() => { for (const { run } of ([...stage.frames] as Frame[]).sort((a, b) => a.priority - b.priority)) run(stage.state, 0.016); });
        return draws.mock.calls.length > 0;
    };
    return {
        frame, unmount, show: (at: Placement, width?: number) => rerender(view(at, width)),
        wait: () => act(() => { vi.advanceTimersByTime(20); }),
        whole: () => canvas.dataset.stageBuiltAt !== undefined,
        has: (step: number) => document.querySelector(`[name="world-step-${step}"]`) !== null,
    };
}

beforeEach(() => {
    vi.useFakeTimers();
    stage.camera = new OrthographicCamera();
    Object.assign(stage.tones, one(WORLD_TOKENS));
    [ready, lost] = [true, false];
    compile.mockClear();
    setSize.mockClear();
});
afterEach(() => { cleanup(); vi.useRealTimers(); });

/** The World after another view, with its ground on show and its towns in the scene, waiting for their shaders. */
function withTownsWaiting() {
    const on = mount(INSIDE);
    on.frame();
    on.show(WORLD);
    on.frame();
    on.frame();
    ready = false;
    on.wait();
    expect(on.has(1)).toBe(true);
    on.frame();
    expect(compile).toHaveBeenCalledTimes(3);
    return on;
}

it('regression: with a step waiting for its shaders, a camera move and a resize are still drawn', () => {
    const on = withTownsWaiting();
    stage.camera = new OrthographicCamera(-5, 5, 5, -5);
    expect(on.frame()).toBe(true);
    expect(draws).toHaveBeenLastCalledWith(expect.anything(), stage.camera);
    on.show(WORLD, 640);
    expect(setSize).toHaveBeenCalledWith(640, 500);
    expect(on.frame()).toBe(true);
    expect(on.whole()).toBe(false);
});

it('regression: a view that turns into the World while none is built is drawn all the time, and is whole after the last step', () => {
    const on = mount(INSIDE);
    expect([on.frame(), on.whole()]).toEqual([true, true]);
    on.show(WORLD);
    expect([on.frame(), on.whole()]).toEqual([true, false]);
    expect(document.querySelector('[data-testid="towns"]')).toBeNull();
    for (let i = 0; i < 6; i++) { expect(on.frame()).toBe(true); on.wait(); }
    on.frame();
    expect(on.whole()).toBe(true);
    expect(document.querySelector('[data-testid="towns"]')).not.toBeNull();
});

it('regression: a context lost between two steps draws and compiles nothing, and the build goes on when it is back', () => {
    const on = withTownsWaiting(), compiled = compile.mock.calls.length;
    lost = true;
    ready = true;
    on.wait();
    expect([on.frame(), on.whole(), compile.mock.calls.length]).toEqual([false, false, compiled]);
    lost = false;
    for (let i = 0; i < 6; i++) { expect(on.frame()).toBe(true); on.wait(); }
    on.frame();
    expect(on.whole()).toBe(true);
});

it('regression: a stage that goes away while a step\'s shaders compile asks for nothing afterwards', () => {
    const on = withTownsWaiting(), asked = vi.fn();
    on.unmount();
    Object.assign(stage.state, { invalidate: asked });
    ready = true;
    vi.advanceTimersByTime(5_000);
    expect(asked).not.toHaveBeenCalled();
    expect(compile).toHaveBeenCalledTimes(3);
});
