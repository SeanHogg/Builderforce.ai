// @vitest-environment jsdom
/** The whole Esc order over a drawn stage (mockup M:4490-4505): open ask → pick → floor / building → chat focus → blueprint → view, one per key. */
import { fireEvent, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { pushEscapeLayer } from '@builderforce/stage3d/kit';
import { useWorldKeys, type WorldKeySteps } from './useWorldKeys';

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('regression: Esc walks the mockup\'s whole order, one step per key', () => {
    it('open ask → pick → floor → chat focus → blueprint → view, then nothing', () => {
        const calls: string[] = [];
        const state = { ask: true, pick: true, floor: true, focus: true, diagram: true, view: true };
        const host = document.createElement('div');
        host.setAttribute('data-stage-host', '');
        document.body.append(host);
        // The stage's own listener (`useStageEscape`): it takes the key while it has a pick or a floor, else leaves it unclaimed.
        const stage = (event: KeyboardEvent) => {
            if (event.key !== 'Escape' || event.defaultPrevented) return;
            if (state.pick) { state.pick = false; calls.push('pick'); event.preventDefault(); }
            else if (state.floor) { state.floor = false; calls.push('floor'); event.preventDefault(); }
        };
        const steps = (): WorldKeySteps => ({
            find: (selector) => (selector.includes('data-stage-host') ? host : null),
            coachOpen: false, closeCoach: vi.fn(), fullView: false, closeFull: vi.fn(), drawerOpen: false, closeDrawer: vi.fn(),
            walking: () => false, stopWalking: vi.fn(), toggleDrawer: vi.fn(), showSelected: vi.fn(),
            foldAsk: state.ask ? () => { state.ask = false; calls.push('ask'); } : null,
            focus: state.focus ? { clear: () => { state.focus = false; calls.push('focus'); } } : null,
            closeDiagram: state.diagram ? () => { state.diagram = false; calls.push('blueprint'); } : undefined,
            leaveView: state.view ? () => { state.view = false; calls.push('view'); } : undefined,
        });
        const { rerender } = renderHook(() => useWorldKeys(true, steps()));
        window.addEventListener('keydown', stage);
        try {
            for (let i = 0; i < 7; i++) {
                fireEvent.keyDown(window, { key: 'Escape' });
                vi.runAllTimers();
                rerender();
            }
        } finally {
            window.removeEventListener('keydown', stage);
            host.remove();
        }
        expect(calls).toEqual(['ask', 'pick', 'floor', 'focus', 'blueprint', 'view']);
    });

    it('regression: what the host has over the World closes first, and the World keeps its step for the next key', () => {
        const closeFull = vi.fn(), over = vi.fn();
        const steps: WorldKeySteps = { find: () => null, coachOpen: false, closeCoach: vi.fn(), fullView: true, closeFull, drawerOpen: false, closeDrawer: vi.fn(),
            walking: () => false, stopWalking: vi.fn(), toggleDrawer: vi.fn(), showSelected: vi.fn(), focus: null };
        renderHook(() => useWorldKeys(true, steps));
        const close = pushEscapeLayer(() => { over(); close(); });
        fireEvent.keyDown(document.body, { key: 'Escape' });
        vi.runAllTimers();
        expect(over).toHaveBeenCalledTimes(1);
        expect(closeFull).not.toHaveBeenCalled();
        fireEvent.keyDown(document.body, { key: 'Escape' });
        expect(closeFull).toHaveBeenCalledTimes(1);
    });

    it('regression: Esc in the open ask\'s answer box folds the card (a typing target, so it used to be ignored)', () => {
        const foldAsk = vi.fn();
        const card = document.createElement('div');
        card.className = 'aw-askov';
        const box = document.createElement('textarea');
        card.append(box);
        document.body.append(card);
        const steps: WorldKeySteps = { find: () => null, coachOpen: false, closeCoach: vi.fn(), fullView: false, closeFull: vi.fn(), drawerOpen: false, closeDrawer: vi.fn(),
            walking: () => false, stopWalking: vi.fn(), toggleDrawer: vi.fn(), showSelected: vi.fn(), foldAsk, focus: null };
        renderHook(() => useWorldKeys(true, steps));
        try {
            fireEvent.keyDown(box, { key: 'Escape' });
            expect(foldAsk).toHaveBeenCalledTimes(1);
            // Any other typing target still keeps its Esc.
            const elsewhere = document.createElement('input');
            document.body.append(elsewhere);
            fireEvent.keyDown(elsewhere, { key: 'Escape' });
            expect(foldAsk).toHaveBeenCalledTimes(1);
            elsewhere.remove();
        } finally {
            card.remove();
        }
    });
});
