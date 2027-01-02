// @vitest-environment jsdom
/** regression: every session on the ground is drawn as an area of its own colour where it stands, and has a label that enters it. */
import { sessionTone } from '@builderforce/creation-canvas-contract';
import { cleanup, fireEvent, render } from '@testing-library/react';
import type { ReactNode } from 'react';
import type { Mesh } from 'three';
import { afterEach, expect, it, vi } from 'vitest';
import type { Projector } from '@builderforce/stage3d/kit';
import type { PlacedSessionArea } from '@builderforce/creation-canvas-contract';
import { U } from '../../../compute/tasks/placement/levelGeometry';
import { AGENT_WORLD_COPY_EN as copy } from '../../../viewSpec/agentWorldCopy';
import type { StandingSession, WorldSessionEntry, WorldSessions } from '../../../viewSpec/sessions/worldSessions';
import { StageBusContext, type StageBus } from '../../anchor/stageBus';
import { toneOf } from '../field/ribbons';
import { WorkspaceSiteContext } from '../hq/siteContext';
import type { WorldLayerProps } from '../worldLayers';
import { SessionAreas } from './SessionAreas';
import { MOST_LABELS, SessionPlates } from './SessionPlates';

const stage = vi.hoisted(() => ({ mesh: null as unknown, three: null as unknown }));
vi.mock('@react-three/fiber', async (original) => ({
    ...(await original<Record<string, unknown>>()),
    useThree: (pick?: (state: unknown) => unknown) => (pick ? pick(stage.three) : stage.three),
}));
vi.mock('@react-three/drei', () => ({ Html: ({ children }: { children: ReactNode }) => <div>{children}</div> }));
vi.mock('../field/useRibbonMesh', async (original) => {
    const real = await original<typeof import('../field/useRibbonMesh')>();
    return { useRibbonMesh: (...args: Parameters<typeof real.useRibbonMesh>) => { const mesh = real.useRibbonMesh(...args); stage.mesh = mesh; return mesh; } };
});

/** 10 px per design unit. It keeps the buffers it was asked to fill. */
function fakeBus() {
    const filled = new Set<Float64Array>(), frames: (() => void)[] = [];
    const projector = {
        width: 1600, height: 900, key: 'k', pxPerWorld: 10 / U,
        project(x: number, _y: number, z: number, out: Float64Array) { filled.add(out); out[0] = (x / U) * 10; out[1] = (z / U) * 10; return true; },
    } as Projector;
    const bus = { projector, invalidate: vi.fn(), pick: () => null, onFrame: (fn: () => void) => { frames.push(fn); return () => undefined; } } as unknown as StageBus;
    return { bus, filled, frame: () => { for (const fn of frames) fn(); } };
}
const entry = (id: string, area: PlacedSessionArea | null, patch: Partial<WorldSessionEntry> = {}): WorldSessionEntry => ({
    id, title: `Session ${id}`, stand: area ? { on: 'ground', auto: true, area } : { on: 'off' }, objectCount: 3, needsYou: 0, running: false, canEdit: true, ...patch,
});
/** This layer reads the sessions of the site and none of what every layer is handed. */
const NO_LAYER_PROPS = {} as WorldLayerProps;
const label = (id: string) => document.querySelector<HTMLElement>(`[data-session="${id}"]`);

/** The ground painted in one session's colour: its west, east, north and south edge. */
function painted(hue: number) {
    const { geometry } = stage.mesh as Mesh, at = geometry.getAttribute('position'), tones = geometry.getAttribute('color');
    const [r, g, b] = toneOf(sessionTone(hue)), xs: number[] = [], zs: number[] = [];
    for (let i = 0; i < at.count; i += 1) {
        if (Math.abs(tones.getX(i) - r) + Math.abs(tones.getY(i) - g) + Math.abs(tones.getZ(i) - b) > 0.01) continue;
        xs.push(at.getX(i)); zs.push(at.getZ(i));
    }
    return { west: Math.min(...xs), east: Math.max(...xs), north: Math.min(...zs), south: Math.max(...zs) };
}

afterEach(cleanup);

it('regression: each session on the ground has its area and its label, the entered one is marked, and another is entered by its label', () => {
    const { bus } = fakeBus(), canvas = document.createElement('canvas'), enter = vi.fn();
    stage.three = { gl: { domElement: canvas }, invalidate: vi.fn() };
    const areas = { a: { x: 40, y: 20, w: 12, h: 8, hue: 20 }, b: { x: 70, y: 20, w: 12, h: 8, hue: 200 } };
    const sessions: WorldSessions = { list: [entry('a', areas.a), entry('b', areas.b), entry('away', null)], entered: 'a', taken: [], enter, setArea: vi.fn() };
    render(<StageBusContext.Provider value={bus}>
        <WorkspaceSiteContext.Provider value={{ places: [], openPlace: vi.fn(), pickPlace: vi.fn(), sessions }}><SessionAreas {...NO_LAYER_PROPS} /></WorkspaceSiteContext.Provider>
    </StageBusContext.Provider>);

    for (const { x, y, w, h, hue } of Object.values(areas)) {
        const { west, east, north, south } = painted(hue);
        // The edge is drawn along the area's own, half of it outside.
        expect(Math.abs(west - x)).toBeLessThan(0.5);
        expect(Math.abs(east - (x + w))).toBeLessThan(0.5);
        expect(Math.abs(north - y)).toBeLessThan(0.5);
        expect(Math.abs(south - (y + h))).toBeLessThan(0.5);
    }
    expect([label('a')!.hidden, label('b')!.hidden, label('away')]).toEqual([false, false, null]);
    expect([label('a')!.getAttribute('aria-current'), label('b')!.getAttribute('aria-current')]).toEqual(['true', null]);
    expect(label('b')!.style.left).toBe('760px');
    fireEvent.click(label('a')!);
    fireEvent.click(label('b')!);
    expect(enter.mock.calls).toEqual([['b']]);
});

it('regression: with very many sessions only so many labels show, the entered one and one that needs you among them, and a frame reuses its buffer', () => {
    const { bus, filled, frame } = fakeBus();
    const many = Array.from({ length: MOST_LABELS + 5 }, (_, i) =>
        entry(`s${i}`, { x: 5 + (i % 15) * 10, y: 10 + Math.floor(i / 15) * 10, w: 8, h: 6, hue: i }, i === MOST_LABELS + 3 ? { needsYou: 1 } : {}) as StandingSession);
    const last = `s${MOST_LABELS + 4}`, waits = `s${MOST_LABELS + 3}`;
    render(<SessionPlates bus={bus} sessions={many} entered={last} copy={copy} onEnter={vi.fn()} />);
    frame();
    frame();
    expect(many.filter(({ id }) => !label(id)!.hidden)).toHaveLength(MOST_LABELS);
    expect([label(last)!.hidden, label(waits)!.hidden]).toEqual([false, false]);
    expect(filled.size).toBe(1);
});
