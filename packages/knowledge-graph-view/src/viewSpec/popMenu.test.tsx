// @vitest-environment jsdom
/** The shell's ONE pop-up menu: a row's click closes it after the row acted, in one place, so every menu benefits. */
import { act, fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { MenuItem, PopMenu, picksAnItem } from './PopMenu';

const open = () => {
    const details = screen.getByTestId('menu') as HTMLDetailsElement;
    act(() => { details.open = true; details.dispatchEvent(new Event('toggle')); });
    return details;
};

describe('PopMenu', () => {
    it('regression: a row that never calls `close` still closes the menu (Views › a camera left it open)', () => {
        const pick = vi.fn();
        render(<PopMenu label="Views" summary="Views" testId="menu">{() => <MenuItem testId="row" onClick={pick}>Graph</MenuItem>}</PopMenu>);
        const details = open();
        fireEvent.click(screen.getByTestId('row'));
        expect(pick).toHaveBeenCalledTimes(1);
        expect(details.open).toBe(false);
        expect(screen.queryByTestId('row')).toBeNull();
    });

    it('a `keepOpen` row and a click on the body outside any row leave it open', () => {
        render(<PopMenu label="More" summary="More" testId="menu">{() => <>
            <MenuItem testId="more" keepOpen onClick={vi.fn()}>Diagrams…</MenuItem>
            <h6 data-testid="heading">Views</h6>
        </>}</PopMenu>);
        const details = open();
        fireEvent.click(screen.getByTestId('more'));
        fireEvent.click(screen.getByTestId('heading'));
        expect(details.open).toBe(true);
    });

    it('regression: Esc inside the menu closes it and gives the keyboard back to its button', () => {
        render(<PopMenu label="More" summary="More" testId="menu">{() => <MenuItem testId="row" onClick={vi.fn()}>Graph</MenuItem>}</PopMenu>);
        const details = open();
        act(() => screen.getByTestId('row').focus());
        fireEvent.keyDown(window, { key: 'Escape' });
        expect(details.open).toBe(false);
        expect(document.activeElement).toBe(details.querySelector('summary'));
    });

    it('picksAnItem: a menu row or anything inside it, never a keep-open row or a non-row', () => {
        document.body.innerHTML = '<div role="menuitem" id="a"><span id="b"></span></div><div role="menuitem" data-keep-open="true" id="c"></div><p id="d"></p>';
        expect(picksAnItem(document.getElementById('a'))).toBe(true);
        expect(picksAnItem(document.getElementById('b'))).toBe(true);
        expect(picksAnItem(document.getElementById('c'))).toBe(false);
        expect(picksAnItem(document.getElementById('d'))).toBe(false);
        expect(picksAnItem(null)).toBe(false);
    });
});
