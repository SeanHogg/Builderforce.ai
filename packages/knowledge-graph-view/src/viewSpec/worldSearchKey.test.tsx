// @vitest-environment jsdom
/** "/" opens the World's search, in every host that draws the World, and is silent where it would get in somebody's way. */
import { createEvent, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { AgentWorldSurface } from './AgentWorldSurface';

const SEARCH = '.aw-header__search input';
const searchField = () => document.querySelector<HTMLInputElement>(SEARCH);
const extra: Element[] = [];
function add<T extends HTMLElement>(element: T): T {
    extra.push(element);
    document.body.append(element);
    return element;
}
afterEach(() => { for (const element of extra.splice(0)) element.remove(); });

it('regression: "/" opens the search, and the key itself is not typed into it', () => {
    render(<AgentWorldSurface stage={<div />} />);
    expect(searchField()).toBeNull();
    const press = createEvent.keyDown(window, { key: '/' });
    fireEvent(window, press);
    expect(searchField()).not.toBeNull();
    expect(press.defaultPrevented).toBe(true);
});

it.each(['input', 'textarea', 'select'])('regression: "/" is left to somebody who is typing (%s)', (tag) => {
    render(<AgentWorldSurface stage={<div />} />);
    const press = createEvent.keyDown(add(document.createElement(tag)), { key: '/' });
    fireEvent(extra[0]!, press);
    expect(searchField()).toBeNull();
    expect(press.defaultPrevented).toBe(false);
});

it('regression: "/" does nothing with a modifier, held down, or while a dialog is open', () => {
    render(<AgentWorldSurface stage={<div />} />);
    fireEvent.keyDown(window, { key: '/', ctrlKey: true });
    fireEvent.keyDown(window, { key: '/', repeat: true });
    add(document.createElement('div')).setAttribute('aria-modal', 'true');
    fireEvent.keyDown(window, { key: '/' });
    expect(searchField()).toBeNull();
});

it('regression: a World that a page covers does not answer "/"', () => {
    render(<AgentWorldSurface stage={<div />} covered />);
    fireEvent.keyDown(window, { key: '/' });
    expect(searchField()).toBeNull();
    expect(screen.getByTestId('agent-world-surface')).toBeTruthy();
});
