// @vitest-environment jsdom
/** regression: a town's place opens in the World's ONE left panel: focus in and back, Escape, Back, and nothing typed in it is lost. */
import { act, fireEvent, render, screen } from '@testing-library/react';
import { useCallback, useMemo, useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AgentWorldSurface } from '../AgentWorldSurface';
import type { WorldTown } from '../worldTowns';
import type { WorldPlaceView } from './worldPlaceView';

const onVisit = vi.fn();
beforeEach(() => vi.useFakeTimers());
afterEach(() => { vi.useRealTimers(); onVisit.mockClear(); sessionStorage.clear(); localStorage.clear(); });

const SPOT = { town: 'quality', within: 'make' };
const settle = () => act(() => { vi.runAllTimers(); });
const press = (el: HTMLElement) => { el.focus(); fireEvent.click(el); settle(); };
const escape = () => { fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' }); settle(); };
const isOpen = () => screen.getByTestId('agent-world-surface').getAttribute('data-open') === 'true';
const place = () => screen.queryByTestId('agent-world-place');

/** A host whose page is an element of its own, as the web's is: the World only gives it a place. */
function Host({ inTown = true }: { inTown?: boolean }) {
    const [open, setOpen] = useState(false), [object, setObject] = useState(false);
    const [page] = useState(() => {
        const field = document.createElement('input');
        field.setAttribute('aria-label', 'a draft');
        return field;
    });
    const pageSlot = useCallback((at: HTMLDivElement | null) => { if (at) at.append(page); else page.remove(); }, [page]);
    const towns = useMemo((): WorldTown[] => [{ id: 'make', name: 'Make', hue: 'areaMake', places: [{ id: 'quality', name: 'Quality', icon: 'check', open: () => setOpen(true) }] }], []);
    const view: WorldPlaceView = { key: 'quality', title: 'Quality', pageSlot, onClose: () => setOpen(false), ...(inTown && { place: 'quality' }) };
    return <>
        <button type="button" onClick={() => setOpen(true)}>open the place</button>
        <button type="button" onClick={() => setObject(!object)}>the room</button>
        <AgentWorldSurface initiallyOpen={false} towns={towns} spot={inTown ? SPOT : null} onVisit={onVisit} {...(open && { place: view })}
            objectView={object ? { title: 'Room', running: false, body: <p>room</p>, onClose: () => setObject(false) } : undefined} />
    </>;
}

describe('a place open over the World', () => {
    it.each([
        ['its close button', () => press(screen.getByTestId('agent-world-place-close'))],
        ['Escape', escape],
    ])('regression: takes focus as it opens, and %s closes it and gives focus back', (_by, close) => {
        render(<Host />);
        const opener = screen.getByText('open the place');
        press(opener);
        expect(isOpen()).toBe(true);
        expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Quality' }));
        close();
        expect(place()).toBeNull();
        expect(isOpen()).toBe(false);
        expect(document.activeElement).toBe(opener);
    });

    it('regression: Back closes it to its town, or to the whole World where it stands in none', () => {
        const { unmount } = render(<Host />);
        press(screen.getByText('open the place'));
        press(screen.getByTestId('agent-world-place-back'));
        expect(place()).toBeNull();
        expect(onVisit.mock.calls).toEqual([['make']]);
        unmount();
        onVisit.mockClear();
        render(<Host inTown={false} />);
        press(screen.getByText('open the place'));
        press(screen.getByTestId('agent-world-place-back'));
        expect(place()).toBeNull();
        expect(onVisit.mock.calls).toEqual([[null]]);
    });

    it('regression: another panel opened in front keeps the page, and it is back as it was once that is closed', () => {
        render(<Host />);
        press(screen.getByText('open the place'));
        const draft = screen.getByLabelText<HTMLInputElement>('a draft');
        draft.value = 'half a thought';
        press(screen.getByText('the room'));
        expect(place()!.hidden).toBe(true);
        expect(screen.getAllByTestId('agent-world-drawer')).toHaveLength(1);
        press(screen.getByText('the room'));
        expect(place()!.hidden).toBe(false);
        expect(screen.getByLabelText<HTMLInputElement>('a draft')).toBe(draft);
        expect(draft.value).toBe('half a thought');
    });
});
