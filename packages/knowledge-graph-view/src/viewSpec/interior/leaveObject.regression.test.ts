// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { escapeStep, type WorldKeySteps } from '../useWorldKeys';

afterEach(() => { document.body.innerHTML = ''; });

const stepsIn = (over: Partial<WorldKeySteps>): WorldKeySteps => ({
    find: () => null, coachOpen: false, closeCoach: vi.fn(), fullView: false, closeFull: vi.fn(), drawerOpen: true, closeDrawer: vi.fn(),
    walking: () => false, stopWalking: vi.fn(), focus: null, toggleDrawer: vi.fn(), showSelected: vi.fn(), ...over,
});

describe('Esc inside an object', () => {
    it('regression: steps out of the object even with the keyboard in its panel, which closing would have left in one go', () => {
        const drawer = document.createElement('div'), button = document.createElement('button');
        drawer.append(button);
        const leaveObject = vi.fn();
        const steps = stepsIn({ leaveObject, find: (selector) => (selector.includes('drawer') ? drawer : null) });
        expect(escapeStep(steps, button)).toBe(true);
        expect(leaveObject).toHaveBeenCalledTimes(1);
        expect(steps.closeDrawer).not.toHaveBeenCalled();
    });

    it('a full view over it closes first', () => {
        const leaveObject = vi.fn();
        const steps = stepsIn({ leaveObject, fullView: true });
        escapeStep(steps, null);
        expect(steps.closeFull).toHaveBeenCalled();
        expect(leaveObject).not.toHaveBeenCalled();
    });
});
