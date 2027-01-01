// @vitest-environment jsdom
/** The picked object's bar is one icon row: a name on every icon, what is on reads pressed, and the arrow keys walk it. */
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Projector } from '@builderforce/stage3d/kit';
import { AGENT_WORLD_COPY_EN as copy } from '../../viewSpec/agentWorldCopy';
import type { StageBus } from '../anchor/stageBus';
import { ActionBar } from './ActionBar';
import type { ActionPorts, Target } from './affordances';
import { target } from './targetFixture';

afterEach(cleanup);

const projector = { width: 800, height: 600, key: 'k', pxPerWorld: 1, project(_x: number, _y: number, _z: number, out: Float64Array) { out[0] = 400; out[1] = 300; return true; } } as Projector;
const bus = { projector, onFrame: () => () => true } as unknown as StageBus;
const draw = (picked: Target, ports: ActionPorts) => {
    render(<ActionBar bus={bus} copy={copy} ports={ports} target={picked} live={() => picked} focusFirst onClose={vi.fn()} />);
    return within(screen.getByRole('toolbar', { name: copy.actionBar })).getAllByRole('button');
};

describe('regression: the action bar is icons', () => {
    it('regression: each action is an icon whose words are out of sight but still its name', () => {
        const buttons = draw(target('building', { source: 'mark', ref: 'node:api' }), { choose: vi.fn(), enterMark: vi.fn() });
        expect(buttons.map((button) => button.textContent)).toEqual([copy.actEnter, copy.actCode, copy.actWho, copy.actReview]);
        for (const button of buttons) {
            expect(button.querySelector('svg')).toBeTruthy();
            expect(button.title).toBe(button.textContent);
            expect(button.hasAttribute('data-shown')).toBe(false);
            expect(button.hasAttribute('aria-pressed')).toBe(false);
        }
    });

    it('regression: a toggle that is on is pressed and selected, so its words show', () => {
        const ports: ActionPorts = { openPlace: vi.fn(), object: { actions: () => ({ lock: vi.fn() }), locked: () => true } };
        const unlock = draw(target('card', { source: 'place' }), ports).find((button) => button.textContent === copy.actUnlock)!;
        expect(unlock.getAttribute('aria-pressed')).toBe('true');
        expect(unlock.getAttribute('data-selected')).toBe('true');
    });

    it('regression: an arrow key moves to the next action without running it', () => {
        const choose = vi.fn(), enterMark = vi.fn();
        const buttons = draw(target('building', { source: 'mark', ref: 'node:api' }), { choose, enterMark });
        expect(document.activeElement).toBe(buttons[0]);
        fireEvent.keyDown(buttons[0]!, { key: 'ArrowRight' });
        expect(document.activeElement).toBe(buttons[1]);
        fireEvent.keyDown(buttons[1]!, { key: 'End' });
        expect(document.activeElement).toBe(buttons[3]);
        expect(choose).not.toHaveBeenCalled();
        expect(enterMark).not.toHaveBeenCalled();
    });
});
