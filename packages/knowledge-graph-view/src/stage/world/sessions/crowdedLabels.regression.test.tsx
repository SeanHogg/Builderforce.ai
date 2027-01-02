// @vitest-environment jsdom
/** regression: where sessions stand close together their labels do not run down over the towns and the sea. */
import { cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { Projector } from '@builderforce/stage3d/kit';
import { U } from '../../../compute/tasks/placement/levelGeometry';
import { AGENT_WORLD_COPY_EN as copy } from '../../../viewSpec/agentWorldCopy';
import type { StandingSession } from '../../../viewSpec/sessions/worldSessions';
import type { StageBus } from '../../anchor/stageBus';
import { setPlacedSigns } from '../signs/placedSigns';
import { SessionPlates } from './SessionPlates';

beforeEach(() => {
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(100);
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(30);
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

/** A stage of `zoom` px per design unit. */
function stage(zoom: number) {
    const view = { zoom }, frames: (() => void)[] = [];
    const projector = {
        width: 1600, height: 900, key: 'k', pxPerWorld: zoom / U,
        project(x: number, _y: number, z: number, out: Float64Array) { out[0] = (x / U) * view.zoom; out[1] = (z / U) * view.zoom; return true; },
    } as Projector;
    const bus = { projector, invalidate: vi.fn(), onFrame: (fn: () => void) => { frames.push(fn); return () => undefined; } } as unknown as StageBus;
    return { bus, view, frame: () => { for (const fn of frames) fn(); } };
}
const session = (id: string, x: number, patch: Partial<StandingSession> = {}): StandingSession => ({
    id, title: id, stand: { on: 'ground', auto: true, area: { x, y: 20, w: 2, h: 2, hue: 20 } }, objectCount: 1, needsYou: 0, running: false, canEdit: true, ...patch,
});
const label = (id: string) => document.querySelector<HTMLElement>(`[data-session="${id}"]`)!;
const shown = (ids: readonly string[]) => ids.filter((id) => !label(id).hidden);

it('regression: a label without room at its area hides, the one that needs you before the others, and zooming in shows them all', () => {
    const { bus, view, frame } = stage(10), ids = ['rest', 'running', 'waits'];
    render(<SessionPlates bus={bus} entered={null} copy={copy} onEnter={vi.fn()}
        sessions={[session('rest', 10), session('running', 14, { running: true }), session('waits', 18, { needsYou: 1 })]} />);
    frame();
    expect(shown(ids)).toEqual(['waits']);
    expect(label('waits').style.top).toBe('200px');
    view.zoom = 40;
    frame();
    expect(shown(ids)).toEqual(ids);
});

it('regression: on a town\'s sign, the session the person is in steps below it and any other hides', () => {
    const { bus, frame } = stage(10);
    setPlacedSigns(bus, [{ x: 310, y: 210, h: 30, half: 60 }, { x: 710, y: 210, h: 30, half: 60 }]);
    render(<SessionPlates bus={bus} entered="here" copy={copy} onEnter={vi.fn()} sessions={[session('here', 30), session('other', 70, { needsYou: 1 })]} />);
    frame();
    expect([label('here').hidden, label('other').hidden]).toEqual([false, true]);
    expect(label('here').style.top).toBe('248px');
});
