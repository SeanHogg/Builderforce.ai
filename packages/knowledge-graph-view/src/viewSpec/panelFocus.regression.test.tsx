// @vitest-environment jsdom
/** Escape closes the World's side panel from wherever focus is, and focus goes back to the control that opened it. */
import { act, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AgentWorldSurface } from './AgentWorldSurface';

beforeEach(() => vi.useFakeTimers());
afterEach(() => { vi.useRealTimers(); sessionStorage.clear(); localStorage.clear(); });

const isOpen = () => screen.getByTestId('agent-world-surface').getAttribute('data-open') === 'true';
const escape = () => act(() => { fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' }); vi.runAllTimers(); });
const press = (el: HTMLElement) => { el.focus(); fireEvent.click(el); };

/** The World with the host's own chat beside it, and a button of the host that opens an object's panel. */
function Host({ menu = false, declines = false }: { menu?: boolean; declines?: boolean }) {
    const [object, setObject] = useState(false);
    return <>
        <button type="button" onClick={() => setObject(true)}>open the room</button>
        {menu ? <button type="button" aria-haspopup="menu" aria-expanded="true">a menu</button> : null}
        <button type="button" onClick={() => setObject(false)}>the host closes it</button>
        <AgentWorldSurface initiallyOpen={false}
            objectView={object ? { title: 'Room', running: false, body: <p>room</p>, onClose: () => { if (!declines) setObject(false); } } : undefined} />
        <textarea aria-label="prompt" />
        <input aria-label="field" />
    </>;
}

describe('the left panel', () => {
    it('regression: opening it moves focus to its close button, and Escape gives it back to the chevron', () => {
        render(<Host />);
        press(screen.getByTestId('agent-world-chevron'));
        expect(document.activeElement).toBe(screen.getByTestId('agent-world-close'));
        escape();
        expect(isOpen()).toBe(false);
        expect(document.activeElement).toBe(screen.getByTestId('agent-world-chevron'));
    });

    it('regression: its close button gives focus back as well', () => {
        render(<Host />);
        press(screen.getByTestId('agent-world-chevron'));
        press(screen.getByTestId('agent-world-close'));
        expect(document.activeElement).toBe(screen.getByTestId('agent-world-chevron'));
    });

    it('regression: Escape in the prompt closes it and focus returns to the chevron', () => {
        render(<Host />);
        press(screen.getByTestId('agent-world-chevron'));
        screen.getByLabelText('prompt').focus();
        escape();
        expect(isOpen()).toBe(false);
        expect(document.activeElement).toBe(screen.getByTestId('agent-world-chevron'));
    });
});

describe('an object\'s panel', () => {
    it('regression: Escape closes it with focus still on the control that opened it, or in the prompt', () => {
        render(<Host />);
        const opener = screen.getByText('open the room');
        press(opener);
        expect(document.activeElement).toBe(opener);
        escape();
        expect(isOpen()).toBe(false);
        expect(document.activeElement).toBe(opener);
        press(opener);
        screen.getByLabelText('prompt').focus();
        escape();
        expect(isOpen()).toBe(false);
        expect(document.activeElement).toBe(opener);
    });
});

describe('a close the host declines', () => {
    it('regression: a later close does not take focus from where the person is by then', () => {
        render(<Host declines />);
        press(screen.getByText('open the room'));
        escape();
        expect(isOpen()).toBe(true);
        const other = screen.getByText('the host closes it');
        press(other);
        expect(isOpen()).toBe(false);
        expect(document.activeElement).toBe(other);
    });
});

describe('Escape that is somebody else\'s', () => {
    it('regression: an open menu, a handled key and a one-line field keep it', () => {
        const { rerender } = render(<Host menu />);
        press(screen.getByTestId('agent-world-chevron'));
        screen.getByText('a menu').focus();
        escape();
        expect(isOpen()).toBe(true);
        rerender(<Host />);
        screen.getByLabelText('field').focus();
        escape();
        expect(isOpen()).toBe(true);
        const box = screen.getByLabelText('prompt');
        const mine = (event: KeyboardEvent) => event.preventDefault();
        box.addEventListener('keydown', mine);
        box.focus();
        escape();
        expect(isOpen()).toBe(true);
        box.removeEventListener('keydown', mine);
        escape();
        expect(isOpen()).toBe(false);
    });
});
