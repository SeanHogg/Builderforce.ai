// @vitest-environment jsdom
/** A plate hidden at the stage's edge measured 0 × 0 after every commit, was judged to fit, and flashed for one frame. */
import { render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Projector } from '@builderforce/stage3d/kit';
import { StageBus } from '../../anchor/stageBus';
import { AGENT_WORLD_COPY_EN as copy } from '../../../viewSpec/agentWorldCopy';
import type { AgentWorldRow } from '../../../viewSpec/agentWorldTypes';
import { plateHeightOf } from './plateHeights';
import { SignSizes } from './signFrame';
import { SignsOverlay } from './WorldSigns';

afterEach(() => vi.restoreAllMocks());

describe('a plate hidden at the edge', () => {
    it('regression: it stays hidden after a re-render, and its height stays known to its badge', () => {
        // As a browser lays out: a hidden element has no box.
        vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(function (this: HTMLElement) { return this.hidden ? 0 : 120; });
        vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function (this: HTMLElement) { return this.hidden ? 0 : 38; });
        // The point is on the free stage (its right edge is 740), a 120px plate on it is not.
        const projector: Projector = { width: 800, height: 600, pxPerWorld: 1, key: 'k', project(_x, _y, _z, out) { out[0] = 720; out[1] = 300; return true; } };
        const bus = new StageBus();
        bus.frame(projector);
        const places: AgentWorldRow[] = [{ id: 'canvas:launch', title: 'Launch', landmark: 'launch' }];
        const overlay = () => <SignsOverlay bus={bus} places={places} copy={copy} agents={[]} />;
        const view = render(overlay());
        bus.frame(projector);
        bus.frame(projector);
        const plate = document.querySelector<HTMLElement>('[data-place="landmark:launch"]')!;
        expect(plate.hidden).toBe(true);
        view.rerender(overlay());
        bus.frame(projector);
        expect(plate.hidden).toBe(true);
        expect(plateHeightOf(bus, 'landmark:launch')).toBe(38);
        view.unmount();
        expect(plateHeightOf(bus, 'landmark:launch')).toBeUndefined();
    });
});

describe('the sign sizes across a commit', () => {
    it('regression: a hidden sign keeps its last size, a shown one is measured afresh, and a sign that is gone is dropped', () => {
        let size = { width: 100, height: 30 };
        const sizes = new SignSizes(() => size);
        const kept = document.createElement('div'), gone = document.createElement('div');
        sizes.get(kept);
        sizes.get(gone);
        sizes.refresh([kept]);
        size = { width: 0, height: 0 };
        kept.hidden = gone.hidden = true;
        expect(sizes.get(kept)).toEqual({ width: 100, height: 30 });
        expect(sizes.get(gone)).toEqual({ width: 0, height: 0 });
        kept.hidden = false;
        size = { width: 90, height: 38 };
        sizes.refresh([kept]);
        expect(sizes.get(kept)).toEqual({ width: 90, height: 38 });
    });
});
