// @vitest-environment jsdom
/** The object panel's actions are icons; the words show on what is selected. */
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AGENT_WORLD_COPY_EN as copy } from './agentWorldCopy';
import { ObjectPanel } from './ObjectPanel';
import type { ObjectViewModel } from './objectViewModel';

afterEach(cleanup);

const view = (extra: Partial<ObjectViewModel> = {}): ObjectViewModel => ({
    title: 'Shop', running: true, body: <p>site</p>, onClose: vi.fn(), onRun: vi.fn(), onStop: vi.fn(), onPublish: vi.fn(), ...extra,
});
const wordsShown = (button: HTMLElement) => button.hasAttribute('data-shown');

describe('regression: the object panel draws its actions as icons', () => {
    it('regression: every header action is an icon with a name and a tooltip, its words out of sight', () => {
        render(<ObjectPanel copy={copy} view={view()} />);
        const head = screen.getByTestId('agent-world-object').querySelector<HTMLElement>('.aw-ohead')!;
        const actions = within(within(head).getByRole('toolbar', { name: copy.actionBar })).getAllByRole('button');
        expect(actions.map((button) => button.textContent)).toEqual([copy.stop, copy.publish, copy.fullScreen, copy.close]);
        for (const button of actions) {
            expect(button.querySelector('svg')).toBeTruthy();
            expect(button.title).toBeTruthy();
            expect(wordsShown(button)).toBe(false);
        }
    });

    it('regression: of the readings only the selected one shows its words', () => {
        const readings = { tabs: [{ id: 'preview', label: 'Preview', icon: 'eye' }, { id: 'code', label: 'Code', icon: 'code' }], active: 'code', onChange: vi.fn() };
        render(<ObjectPanel copy={copy} view={view({ readings })} />);
        const buttons = within(screen.getByTestId('agent-world-object-readings')).getAllByRole('button');
        expect(buttons.map((button) => [button.textContent, wordsShown(button)])).toEqual([['Preview', false], ['Code', true]]);
    });

    it('regression: the Problems count stays in sight while its panel is closed', () => {
        render(<ObjectPanel copy={copy} view={view({ problems: <p>one</p>, problemCount: 2 })} />);
        const problems = screen.getByRole('button', { name: 'Problems (2)' });
        expect(problems.querySelector('.count')?.textContent).toBe('2');
        // It opens something, so it says that it is closed (`IconBarItem.expands`).
        expect(problems.getAttribute('aria-expanded')).toBe('false');
        fireEvent.click(problems);
        expect(screen.getByText('one')).toBeTruthy();
        expect(problems.getAttribute('aria-expanded')).toBe('true');
        expect(problems.querySelector('.count')).toBeNull();
    });
});
