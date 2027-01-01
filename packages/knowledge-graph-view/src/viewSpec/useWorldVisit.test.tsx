// @vitest-environment jsdom
import { renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { RigChrome } from './worldGraph';
import { useWorldVisit, type WorldVisit, type WorldVisitPorts } from './useWorldVisit';

const GROUND = { x: 4, z: 9, width: 18, depth: 18 };
const rigOf = () => ({ nav: vi.fn(), focus: vi.fn(), heading: 0, depth: 1 }) satisfies RigChrome;

function ports(over: Partial<WorldVisitPorts> = {}): WorldVisitPorts {
    return { rig: rigOf(), away: false, comeOut: vi.fn(), groundOf: () => GROUND, onVisited: vi.fn(), ...over };
}
const mount = (visit: WorldVisit | undefined, given: WorldVisitPorts) =>
    renderHook(({ v, p }: { v: WorldVisit | undefined; p: WorldVisitPorts }) => useWorldVisit(v, p), { initialProps: { v: visit, p: given } });

describe('useWorldVisit', () => {
    it('regression: choosing a town flies the World to its ground, once per ask', () => {
        const p = ports();
        const rig = p.rig as ReturnType<typeof rigOf>;
        const { rerender } = mount({ town: 'make', nonce: 1 }, p);
        expect(rig.focus).toHaveBeenCalledExactlyOnceWith(GROUND);
        expect(p.onVisited).toHaveBeenCalledWith(1);
        // The rig republishes as the camera settles: the same ask does not fly again.
        const settled = ports();
        rerender({ v: { town: 'make', nonce: 1 }, p: settled });
        expect((settled.rig as ReturnType<typeof rigOf>).focus).not.toHaveBeenCalled();
        rerender({ v: { town: 'make', nonce: 2 }, p: settled });
        expect((settled.rig as ReturnType<typeof rigOf>).focus).toHaveBeenCalledTimes(1);
    });

    it('World, and a town that does not stand here, show the whole World', () => {
        const world = ports();
        mount({ town: null, nonce: 1 }, world);
        expect(world.rig!.nav).toHaveBeenCalledWith('reset');
        const absent = ports({ groundOf: () => null });
        mount({ town: 'reach', nonce: 1 }, absent);
        expect(absent.rig!.nav).toHaveBeenCalledWith('reset');
    });

    it('comes out of a building first, then flies when the city is up', () => {
        const inside = ports({ away: true });
        const { rerender } = mount({ town: 'run', nonce: 1 }, inside);
        expect(inside.comeOut).toHaveBeenCalledTimes(1);
        expect((inside.rig as ReturnType<typeof rigOf>).focus).not.toHaveBeenCalled();
        const city = ports();
        rerender({ v: { town: 'run', nonce: 1 }, p: city });
        expect((city.rig as ReturnType<typeof rigOf>).focus).toHaveBeenCalledWith(GROUND);
    });

    it('waits for a camera, and flies nowhere without an ask', () => {
        const none = ports({ rig: null });
        const { rerender } = mount({ town: 'idea', nonce: 1 }, none);
        expect(none.onVisited).not.toHaveBeenCalled();
        const up = ports();
        rerender({ v: { town: 'idea', nonce: 1 }, p: up });
        expect(up.onVisited).toHaveBeenCalledTimes(1);
        const idle = ports();
        mount(undefined, idle);
        expect(idle.rig!.nav).not.toHaveBeenCalled();
    });
});
