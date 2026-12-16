// @vitest-environment jsdom
/** WP-I wiring: under the world camera model the zoom track flies straight to the point's distance (the stage's `track`). */
import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AGENT_WORLD_COPY_EN as copy } from './agentWorldCopy';
import type { RigChrome } from './worldGraph';
import { WorldNavRail } from './WorldNavRail';

beforeEach(() => {
    if (!('PointerEvent' in window)) vi.stubGlobal('PointerEvent', MouseEvent);
});
afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
});

const rigOf = (extra: Partial<RigChrome> = {}): RigChrome => ({ nav: vi.fn(), heading: 0, depth: 1, track: vi.fn(), ...extra });

describe('regression: the zoom track drives the world camera model', () => {
    it('a press flies to the point (from the top) through track, never through nav steps', () => {
        const rig = rigOf({ zoom: 0.25 });
        render(<WorldNavRail copy={copy} rig={rig} flat={false} onFlat={vi.fn()} onHelp={vi.fn()} />);
        const track = screen.getByTestId('agent-world-zoomtrack');
        vi.spyOn(track, 'getBoundingClientRect').mockReturnValue({ top: 100, height: 120, left: 0, right: 6, bottom: 220, width: 6, x: 0, y: 100, toJSON: () => ({}) } as DOMRect);
        fireEvent.pointerDown(track, { clientY: 130 });
        expect(rig.track).toHaveBeenCalledWith(0.25);
        expect(rig.nav).not.toHaveBeenCalled();
    });

    it('the keys move the knob an eighth of the track (clamped) through track', () => {
        const rig = rigOf({ zoom: 0.5 });
        render(<WorldNavRail copy={copy} rig={rig} flat={false} onFlat={vi.fn()} onHelp={vi.fn()} />);
        const track = screen.getByTestId('agent-world-zoomtrack');
        fireEvent.keyDown(track, { key: 'ArrowDown' });
        fireEvent.keyDown(track, { key: 'Home' });
        fireEvent.keyDown(track, { key: 'End' });
        expect((rig.track as ReturnType<typeof vi.fn>).mock.calls.map((c) => c[0])).toEqual([0.625, 0, 1]);
        expect(rig.nav).not.toHaveBeenCalled();
    });

    it('− and + still go through the stage\'s nav (which dollies by the world factors)', () => {
        const rig = rigOf({ zoom: 0.5 });
        render(<WorldNavRail copy={copy} rig={rig} flat={false} onFlat={vi.fn()} onHelp={vi.fn()} />);
        fireEvent.click(screen.getByTestId('agent-world-zoomrail').querySelector('[data-nav="out"]')!);
        fireEvent.click(screen.getByTestId('agent-world-zoomrail').querySelector('[data-nav="in"]')!);
        expect((rig.nav as ReturnType<typeof vi.fn>).mock.calls.map((c) => c[0])).toEqual(['out', 'in']);
    });
});
