// @vitest-environment jsdom
/** WP-F perf: the signs layer reads layout once per changed sign and writes after every read of the frame. */
import { render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Projector } from '@builderforce/stage3d/kit';
import { StageBus } from '../../anchor/stageBus';
import { AGENT_WORLD_COPY_EN as copy } from '../../../viewSpec/agentWorldCopy';
import type { AgentWorldRow } from '../../../viewSpec/agentWorldTypes';
import { SignsOverlay } from './WorldSigns';
import { applySignWrites, SignSizes } from './signFrame';

const projector = (pxPerWorld = 1): Projector => ({
    width: 800, height: 600, pxPerWorld, key: 'k' + pxPerWorld,
    project(_x, _y, _z, out) { out[0] = 400; out[1] = 300; return true; },
});
const shop: AgentWorldRow = { id: 'object:shop', title: 'shop-site', landmark: 'site', url: 'shop.builderforce.app' };
const tour: AgentWorldRow = { id: 'tour', title: 'Present', landmark: 'launch' };
const lots = { run: { 'object:shop': 'running' as const } };

afterEach(() => vi.restoreAllMocks());

describe('the sign size cache', () => {
    it('regression: a sign is measured once, then read from the cache until it is invalidated', () => {
        const read = vi.fn(() => ({ width: 10, height: 4 }));
        const sizes = new SignSizes(read);
        const el = document.createElement('div');
        expect(sizes.get(el)).toEqual({ width: 10, height: 4 });
        sizes.get(el);
        expect(read).toHaveBeenCalledTimes(1);
        sizes.invalidate(el);
        sizes.get(el);
        expect(read).toHaveBeenCalledTimes(2);
    });

    it('regression: a write that can resize a sign (flag flipped, shown again) drops its size; an unchanged write keeps it', () => {
        const read = vi.fn(() => ({ width: 10, height: 4 }));
        const sizes = new SignSizes(read);
        const el = document.createElement('div');
        el.hidden = true;
        sizes.get(el);
        applySignWrites([{ el, hidden: false, at: { x: 1.4, y: 2.6 } }], sizes);
        expect(el.hidden).toBe(false);
        expect([el.style.left, el.style.top]).toEqual(['1px', '3px']);
        sizes.get(el);
        expect(read).toHaveBeenCalledTimes(2);
        applySignWrites([{ el, hidden: false, at: { x: 1, y: 3 }, flag: { name: 'near', on: true } }], sizes);
        expect(el.dataset.near).toBe('');
        sizes.get(el);
        expect(read).toHaveBeenCalledTimes(3);
        applySignWrites([{ el, hidden: false, at: { x: 1, y: 3 }, flag: { name: 'near', on: true } }], sizes);
        sizes.get(el);
        expect(read).toHaveBeenCalledTimes(3);
    });
});

describe('the signs layer frame', () => {
    const spyLayout = (log: string[]) => {
        vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(() => { log.push('read'); return 120; });
        vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(() => { log.push('read'); return 40; });
        const hidden = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'hidden')!;
        vi.spyOn(HTMLElement.prototype, 'hidden', 'set').mockImplementation(function (this: HTMLElement, on: boolean) {
            log.push('write');
            hidden.set!.call(this, on);
        });
    };

    it('regression: a frame with unchanged signs performs no layout reads', () => {
        const log: string[] = [];
        spyLayout(log);
        const bus = new StageBus();
        bus.frame(projector());
        render(<SignsOverlay bus={bus} places={[shop, tour]} lots={lots} copy={copy} agents={[]} />);
        // The first frames measure (new signs, signs shown for the first time); then nothing has changed.
        bus.frame(projector());
        log.length = 0;
        bus.frame(projector());
        bus.frame(projector());
        expect(log.filter((entry) => entry === 'read')).toEqual([]);
    });

    it('regression: within a frame every layout read comes before the first write', () => {
        const log: string[] = [];
        spyLayout(log);
        const bus = new StageBus();
        bus.frame(projector());
        // The same places and agents across renders: a re-render commits without re-placing, so the next frame measures.
        const places = [shop, tour], agents: never[] = [];
        const view = render(<SignsOverlay bus={bus} places={places} lots={lots} copy={copy} agents={agents} />);
        bus.frame(projector());
        // A commit re-measures every sign; zooming out hides the lot sign and shows its badge (writes).
        view.rerender(<SignsOverlay bus={bus} places={places} lots={lots} copy={copy} agents={agents} />);
        log.length = 0;
        bus.frame(projector(0.1));
        expect(log).toContain('read');
        expect(log).toContain('write');
        expect(log.lastIndexOf('read')).toBeLessThan(log.indexOf('write'));
    });
});
