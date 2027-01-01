// @vitest-environment jsdom
/**
 * The ONE left panel slides OVER the world; the world never moves or resizes (mockup M:31, M:37-43). Collapsed it is the
 * 28px chevron strip and nothing else. These guard the stylesheets (jsdom does no layout) and the rendered structure.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { AgentWorldSurface } from './AgentWorldSurface';

const here = dirname(fileURLToPath(import.meta.url));
const strip = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, '');
const read = (path: string) => strip(readFileSync(join(here, path), 'utf8'));
const surfaceCss = read('agentWorldSurface.css');
/** Every stylesheet the shell and its stage load beside the drawer's own. */
const shellSheets = ['agentWorldSurface.css', 'objectPanel.css', 'worldHud.css', 'worldHeader.css', 'stageVeil.css'].map(read);

/** Each `selector { declarations }` of a stylesheet, inner rules of @media blocks included. */
function rules(css: string): Array<{ selectors: string[]; body: string }> {
    return [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(([, selector, body]) => ({
        selectors: selector!.split(',').map(part => part.trim()).filter(Boolean), body: body!,
    }));
}

/** The declarations of the rules whose selector list holds exactly `selector`. */
function declarationsOf(css: string, selector: string): string {
    return rules(css).filter(rule => rule.selectors.includes(selector)).map(rule => rule.body).join(';');
}

afterEach(() => { sessionStorage.clear(); localStorage.clear(); });

describe('the left panel overlays a full-bleed stage', () => {
    it('regression: no rule moves, insets or resizes anything in the stage when the drawer opens', () => {
        for (const css of shellSheets) {
            for (const { selectors } of rules(css)) {
                for (const selector of selectors) {
                    // The drawer's open state may style the drawer and what is inside it, never its siblings or the stage.
                    expect(selector, selector).not.toMatch(/:has\(\s*\.aw-drawer/);
                    // The session's tools stand over the stage, not in it: a narrow window puts them away for the panel.
                    if (!selector.includes('.aw-tools')) expect(selector, selector).not.toMatch(/\.aw-shell\[data-open/);
                    expect(selector, selector).not.toMatch(/\.aw-drawer\[data-open[^\]]*\]\s*[~+]/);
                }
            }
        }
    });

    it('regression: the empty lot keeps the whole stage with the drawer open (the old 22rem inset is gone)', () => {
        expect(surfaceCss).not.toMatch(/\.aw-empty-lot\s*\{[^}]*inset-inline-start/);
        expect(declarationsOf(surfaceCss, '.aw-empty-lot')).toMatch(/inset:\s*0/);
    });

    it('regression: the drawer is positioned over the stage, and the stage is never sized around it', () => {
        expect(declarationsOf(surfaceCss, '.aw-drawer')).toMatch(/position:\s*absolute/);
        expect(declarationsOf(surfaceCss, '.aw-drawer')).toMatch(/inset:\s*0 auto 0 0/);
        const stage = declarationsOf(surfaceCss, '.aw-stage');
        expect(stage).not.toMatch(/(^|;|\s)(width|max-width|margin|margin-inline-start|padding|padding-inline-start|grid-template-columns)\s*:/);
        // The world starts right of the collapsed strip only (the mockup's own 28px grid column), whatever the drawer's state.
        expect(declarationsOf(surfaceCss, '.aw-drawer')).toMatch(/width:\s*28px/);
        expect(declarationsOf(surfaceCss, '.aw-stage__content')).toMatch(/inset:\s*0 0 0 28px/);
    });

    it('regression: the first-run card is layered above the drawer, so an open panel never hides its steps', () => {
        expect(declarationsOf(surfaceCss, '.aw-drawer')).toMatch(/z-index:\s*var\(--bf-z-overlay, 20\)/);
        expect(declarationsOf(read('worldHud.css'), '.aw-coach')).toMatch(/z-index:\s*calc\(var\(--bf-z-overlay,20\) \+ 1\)/);
    });

    it('regression: an open drawer casts the theme shadow over the world and slides, except under reduced motion', () => {
        expect(declarationsOf(surfaceCss, '.aw-drawer[data-open=true]')).toMatch(/box-shadow:\s*var\(--stage-shadow\)/);
        expect(surfaceCss).toMatch(/@media \(prefers-reduced-motion: no-preference\)\s*\{\s*\.aw-drawer\[data-open=true\]\s*\{\s*animation:aw-drawer-in \.22s ease;\s*\}/);
        expect(surfaceCss).toMatch(/@keyframes aw-drawer-in\s*\{\s*from\s*\{\s*transform:translateX\(calc\(28px - 100%\)\);\s*\}\s*to\s*\{\s*transform:none;\s*\}\s*\}/);
        // Outside that block nothing animates the drawer.
        const outside = surfaceCss.replace(/@media \(prefers-reduced-motion: no-preference\)\s*\{[^{}]*\{[^{}]*\}\s*\}/g, '');
        const drawerRules = (css: string) => rules(css).filter(rule => rule.selectors.some(selector => /\.aw-drawer(\[[^\]]*\])*$/.test(selector)));
        expect(drawerRules(outside).length).toBeGreaterThan(0);
        for (const { selectors, body } of drawerRules(outside)) expect(body, selectors.join()).not.toMatch(/animation/);
        // Its size is read while it slides (the framing, the resizer), so no width, min-width or anything else of it transitions.
        for (const css of shellSheets) for (const { selectors, body } of drawerRules(css)) expect(body, selectors.join()).not.toMatch(/transition/);
    });

    it('regression: the open drawer is an overlay inside the stage, beside the stage content (never a flow sibling of the stage)', () => {
        render(<AgentWorldSurface />);
        const drawer = screen.getByTestId('agent-world-drawer');
        expect(drawer.getAttribute('data-open')).toBe('true');
        const stage = drawer.parentElement!;
        expect(stage.classList.contains('aw-stage')).toBe(true);
        expect(stage.querySelector(':scope > .aw-stage__content')).not.toBeNull();
        expect(stage.getAttribute('style')).toBeNull();
        expect(stage.querySelector<HTMLElement>(':scope > .aw-stage__content')!.getAttribute('style')).toBeNull();
    });
});

describe('the collapsed panel', () => {
    it('regression: collapsed, the drawer is only its chevron strip: one expand button, no tabs, no panel', () => {
        render(<AgentWorldSurface initiallyOpen={false} />);
        const drawer = screen.getByTestId('agent-world-drawer');
        expect(drawer.getAttribute('data-open')).toBe('false');
        const buttons = within(drawer).getAllByRole('button');
        expect(buttons).toHaveLength(1);
        expect(buttons[0]).toBe(screen.getByTestId('agent-world-chevron'));
        expect(buttons[0]!.getAttribute('aria-expanded')).toBe('false');
        expect(within(drawer).queryByRole('tablist')).toBeNull();
        expect(within(drawer).queryByRole('tabpanel')).toBeNull();
        expect(drawer.querySelector('.aw-drawer__body')).toBeNull();
        expect(drawer.getAttribute('style')).toBeNull();
    });

    it('regression: expanding from the strip opens the overlay without touching the stage', () => {
        render(<AgentWorldSurface initiallyOpen={false} />);
        fireEvent.click(screen.getByTestId('agent-world-chevron'));
        const drawer = screen.getByTestId('agent-world-drawer');
        expect(drawer.getAttribute('data-open')).toBe('true');
        expect(within(drawer).getByRole('tablist')).toBeTruthy();
        expect(drawer.parentElement!.getAttribute('style')).toBeNull();
    });
});
