// @vitest-environment jsdom
/** regression: an open place in the World's left panel: the way back, its width, Close, and a page that is never thrown away. */
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { AGENT_WORLD_COPY_EN as copy } from '../agentWorldCopy';
import { PlacePanel, type PlacePanelProps } from './PlacePanel';
import type { WorldPlaceView } from './worldPlaceView';

const view = (over: Partial<WorldPlaceView> = {}): WorldPlaceView => ({ key: 'quality', title: 'Quality', pageSlot: vi.fn(), onClose: vi.fn(), ...over });
const panel = (over: Partial<PlacePanelProps> = {}) => <PlacePanel copy={copy} view={view()} shown onTown={vi.fn()} onWorld={vi.fn()} {...over} />;
const button = (name: string) => screen.getByTestId(`agent-world-place-${name}`);

describe('an open place', () => {
    it('regression: goes back to its town, and to the World where it stands in none', () => {
        const onTown = vi.fn(), onWorld = vi.fn();
        const { rerender } = render(panel({ town: { depth: 1, name: 'Make' }, onTown, onWorld }));
        expect(button('back').getAttribute('aria-label')).toBe('Back to Make');
        fireEvent.click(button('back'));
        expect(onTown.mock.calls).toEqual([[1]]);
        expect(onWorld).not.toHaveBeenCalled();
        rerender(panel({ onTown, onWorld }));
        expect(button('back').textContent).toBe(copy.worldCrumb);
        fireEvent.click(button('back'));
        expect(onWorld).toHaveBeenCalledTimes(1);
    });

    it('regression: takes the full width and gives it back, and offers neither where there is no room to choose', () => {
        const toggle = vi.fn();
        const { rerender } = render(panel({ view: view({ full: { on: false, toggle } }) }));
        expect([button('width').getAttribute('aria-label'), button('width').getAttribute('aria-pressed')]).toEqual([copy.placeWider, 'false']);
        fireEvent.click(button('width'));
        expect(toggle).toHaveBeenCalledTimes(1);
        rerender(panel({ view: view({ full: { on: true, toggle } }) }));
        expect([button('width').getAttribute('aria-label'), button('width').getAttribute('aria-pressed')]).toEqual([copy.placeNarrower, 'true']);
        rerender(panel());
        expect(screen.queryByTestId('agent-world-place-width')).toBeNull();
    });

    it('closes by its own button', () => {
        const onClose = vi.fn();
        render(panel({ view: view({ onClose }) }));
        fireEvent.click(button('close'));
        expect(onClose).toHaveBeenCalledTimes(1);
    });

    it('regression: behind another panel it is hidden and its page stays in the same element', () => {
        const pageSlot = vi.fn(), open = view({ pageSlot });
        const { rerender, unmount } = render(panel({ view: open }));
        const slot = button('page');
        rerender(panel({ view: open, shown: false }));
        expect(screen.getByTestId('agent-world-place').hidden).toBe(true);
        expect(button('page')).toBe(slot);
        expect(pageSlot.mock.calls).toEqual([[slot]]);
        unmount();
        // React's development build pads the call that lets a ref go with undefined arguments.
        expect(pageSlot.mock.lastCall?.[0]).toBeNull();
    });
});

describe('the keyboard', () => {
    const name = () => screen.getByRole('heading', { name: 'Quality' });

    it('regression: goes to the name of a place that opens, and stays where it is while that place draws again', () => {
        const { rerender } = render(panel());
        expect(document.activeElement).toBe(name());
        button('close').focus();
        rerender(panel());
        expect(document.activeElement).toBe(button('close'));
    });

    it('regression: a place that is back from behind a panel takes it only where that panel left it nowhere', () => {
        const held = document.body.appendChild(document.createElement('button'));
        const { rerender } = render(panel());
        rerender(panel({ shown: false }));
        held.focus();
        rerender(panel());
        expect(document.activeElement).toBe(held);
        rerender(panel({ shown: false }));
        held.remove();
        rerender(panel());
        expect(document.activeElement).toBe(name());
    });
});

it('regression: what is dropped on the page is the page\'s and never the ground\'s behind it', () => {
    const ground = vi.fn();
    render(<div onDragEnter={ground} onDragOver={ground} onDragLeave={ground} onDrop={ground}>{panel()}</div>);
    const page = button('page').appendChild(document.createElement('p'));
    for (const event of [fireEvent.dragEnter, fireEvent.dragOver, fireEvent.dragLeave, fireEvent.drop]) event(page);
    expect(ground).not.toHaveBeenCalled();
});
