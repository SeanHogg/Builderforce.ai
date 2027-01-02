// @vitest-environment jsdom
/** regression: what is in hand in Build: a new decoration, its outline, and the arrow keys that carry it; and Build is done in Look. */
import { renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { WorldModeContext, type WorldMode } from '../../../viewSpec/worldMode';
import { arrowSteps } from '../field/arrowSteps';
import { BuildGhost } from './buildGhost';
import { GROUND, buildTool, handOf } from './buildHand.test-util';
import { paintGrab } from './paintGrab';
import { useLookWhileBuilding } from './useLookWhileBuilding';

it('regression: a decoration goes where the ground is free, and one that is refused says why', () => {
    const { two } = GROUND, tool = buildTool('landscape'), grab = paintGrab(handOf({ tool, layout: { decor: { 'd-1': { kind: 'pine', ...two } } } }), 'lamp');
    expect(grab.at(0, 0).reason).toBe('Overlaps HQ');
    expect(grab.at(3, 68).reason).toBe('Too close to the water');
    expect(grab.at(two.x, two.z).reason).toBe('Overlaps a decoration');
    expect(grab.at(two.x + 3, two.z).reason).toBeNull();
    grab.drop(two.x + 3, two.z);
    expect(tool.add).toHaveBeenCalledExactlyOnceWith({ kind: 'lamp', x: two.x + 3, z: two.z });
});

it('the outline tells its readers once for each change, and no longer once they left', () => {
    const ghost = new BuildGhost(), told = vi.fn(), stop = ghost.subscribe(told), standing = { rects: [], reason: null };
    ghost.show(standing);
    ghost.show(standing);
    expect(told).toHaveBeenCalledOnce();
    stop();
    ghost.show(null);
    expect(told).toHaveBeenCalledOnce();
    expect(ghost.standing).toBeNull();
});

describe('the arrow keys', () => {
    const press = (key: string, more: KeyboardEventInit = {}, on: EventTarget = window) => {
        const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...more });
        on.dispatchEvent(event);
        return event.defaultPrevented;
    };

    it('regression: carry it a step, with Shift a longer one, and no other key does', () => {
        const step = vi.fn(() => true), stop = arrowSteps(step);
        expect([press('ArrowLeft'), press('ArrowDown', { shiftKey: true }), press('a')]).toEqual([true, true, false]);
        expect(step.mock.calls).toEqual([[-1, 0], [0, 4]]);
        stop();
        expect(press('ArrowUp')).toBe(false);
        expect(step).toHaveBeenCalledTimes(2);
    });

    it('regression: stay the page\'s in a text field, and while nothing is carried', () => {
        const step = vi.fn(() => false), stop = arrowSteps(step), field = document.body.appendChild(document.createElement('input'));
        expect(press('ArrowLeft', {}, field)).toBe(false);
        expect(step).not.toHaveBeenCalled();
        expect(press('ArrowLeft')).toBe(false);
        expect(step).toHaveBeenCalledOnce();
        stop();
        field.remove();
    });
});

describe('the World while Build is on', () => {
    function start(first: WorldMode, building: boolean) {
        const setMode = vi.fn<(next: WorldMode) => void>(), tool = buildTool();
        let mode = first;
        const wrapper = ({ children }: { children: ReactNode }) => <WorldModeContext.Provider value={{ mode, setMode }}>{children}</WorldModeContext.Provider>;
        const hook = renderHook(({ on }: { on: boolean }) => useLookWhileBuilding(on ? tool : null), { wrapper, initialProps: { on: building } });
        return { setMode, tool, hook, go: (next: WorldMode, on = true) => { mode = next; hook.rerender({ on }); } };
    }

    it('regression: is put in Look, and another mode ends Build', () => {
        const { setMode, tool, hook, go } = start('walk', true);
        expect(setMode).toHaveBeenCalledExactlyOnceWith('look');
        expect(hook.result.current).toBe(false);
        go('look');
        expect(hook.result.current).toBe(true);
        expect(tool.leave).not.toHaveBeenCalled();
        go('walk');
        expect(tool.leave).toHaveBeenCalledOnce();
    });

    it('keeps its own mode while Build is off', () => {
        const { setMode, tool, go } = start('look', false);
        go('walk', false);
        expect(setMode).not.toHaveBeenCalled();
        expect(tool.leave).not.toHaveBeenCalled();
    });

    it('regression: leaving the open ground ends Build', async () => {
        const { tool, hook } = start('look', true);
        hook.unmount();
        await Promise.resolve();
        expect(tool.leave).toHaveBeenCalledOnce();
    });
});
