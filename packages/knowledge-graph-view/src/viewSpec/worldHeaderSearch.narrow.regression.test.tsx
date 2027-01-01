// @vitest-environment jsdom
/**
 * With the Places menu gone, the World's search is how a place opens without the 3D world (a phone with no WebGL). It must
 * render and stay shown at every width: no narrow-screen class hides it, and its own stylesheet keeps it inside the screen.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { AgentWorldSurface } from './AgentWorldSurface';

const here = dirname(fileURLToPath(import.meta.url));
const strip = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, '');
const surfaceCss = strip(readFileSync(join(here, 'agentWorldSurface.css'), 'utf8'));
const headerCss = strip(readFileSync(join(here, 'worldHeader.css'), 'utf8'));

/** The body of the `@media (max-width:<px>px)` blocks of a stylesheet (one level of nesting). */
function mediaBodies(css: string, px: number): string[] {
    const out: string[] = [];
    const open = new RegExp(`@media\\s*\\(max-width:\\s*${px}px\\)\\s*\\{`, 'g');
    for (const match of css.matchAll(open)) {
        let depth = 1, i = match.index! + match[0].length;
        const start = i;
        while (i < css.length && depth > 0) { if (css[i] === '{') depth += 1; else if (css[i] === '}') depth -= 1; i += 1; }
        out.push(css.slice(start, i - 1));
    }
    return out;
}

/** The narrow-screen hide classes (`hx-<px>`) and the `display:none` selectors of every max-width block. */
function hiddenAtSomeWidth(css: string): string[] {
    const selectors: string[] = [];
    for (const [, px] of css.matchAll(/@media\s*\(max-width:\s*(\d+)px\)/g)) {
        for (const body of mediaBodies(css, Number(px))) {
            for (const [, selector, decls] of body.matchAll(/([^{}]+)\{([^}]*)\}/g)) {
                if (/display\s*:\s*none/.test(decls!)) selectors.push(...selector!.split(',').map((s) => s.trim()));
            }
        }
    }
    return selectors;
}

afterEach(() => { sessionStorage.clear(); });

describe('the World\'s search on a narrow screen', () => {
    it('regression: the search renders and is not hidden at narrow widths (no hx-* class, no display:none rule)', () => {
        render(<AgentWorldSurface />);
        const more = screen.getByTestId('agent-world-more') as HTMLDetailsElement;
        act(() => { more.open = true; more.dispatchEvent(new Event('toggle')); });
        fireEvent.click(within(more).getByTestId('agent-world-more-search'));
        const field = within(screen.getByTestId('agent-world-view-tools')).getByRole('searchbox').closest('label')!;
        expect(field.classList.contains('aw-header__search')).toBe(true);
        expect([...field.classList].filter((name) => /^hx-\d+$/.test(name))).toEqual([]);
        const hidden = [...hiddenAtSomeWidth(surfaceCss), ...hiddenAtSomeWidth(headerCss)];
        for (const name of field.classList) {
            expect(hidden.filter((selector) => selector.split(/[\s>+~]+/).some((part) => part.split(/(?=[.#:[])/).includes(`.${name}`))), name).toEqual([]);
        }
    });

    it('regression: at 360px the open search stays inside the screen, beside the controls that hold it', () => {
        const open = /\.aw-viewtools \.aw-header__search--pop\.aw-field\s*\{([^}]*)\}/.exec(headerCss)![1]!;
        // 96px is the control column and both margins: 264px of a 360px screen, wider than the two controls it must hold.
        expect(open).toMatch(/width\s*:\s*min\(18rem,\s*calc\(100vw - 96px\)\)/);
        expect(open).toMatch(/inset-inline-end\s*:\s*calc\(100% \+ 6px\)/);
    });
});
