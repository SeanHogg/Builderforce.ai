// @vitest-environment jsdom
/**
 * The World on a 360px phone in the web canvas (mockup 561-577): the pressed question is an icon like the others, so the HUD is two
 * rows, and the docked guidance is a short strip instead of a 250x110 card over the lower third. The editor's World keeps its look:
 * every rule is under the web canvas's shell.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { cssRules, mediaDeclarations } from '../testCss';
import { AGENT_WORLD_COPY_EN as copy } from './agentWorldCopy';
import { SiteSign } from './SiteSign';
import { WorldHudPending } from './WorldHudPending';

const here = dirname(fileURLToPath(import.meta.url));
const read = (file: string) => readFileSync(join(here, file), 'utf8');
const HUD = read('worldHud.css');
const SIGN = read('siteSign.css');
const WEB = "[data-canvas-shell]:not([data-host='editor']) ";
const hud = (selector: string) => mediaDeclarations(HUD, '@media (max-width:760px)', WEB + selector);
const CARD = '.aw-stage > .aw-sign[data-guidance]';
const sign = (selector: string) => mediaDeclarations(SIGN, '@media (max-width: 760px)', WEB + selector);

describe('regression: the phone HUD is two rows', () => {
    it('regression: the World\'s question row hides the pressed question\'s words; every button keeps its name, and the rule names no other row', () => {
        expect(hud('.aw-hud-group > .bf-iconbar .bf-iconbar__label')).toContain('display:none');
        render(<WorldHudPending reason="why" />);
        for (const button of screen.getByTestId('agent-world-hud-pending-row').querySelectorAll('.bf-iconbar__item')) expect(button.getAttribute('aria-label')).toBeTruthy();
        const hides = cssRules(HUD).filter((rule) => rule.body.includes('display:none')).flatMap((rule) => rule.selectors).filter((selector) => /\.bf-iconbar__label$/.test(selector));
        for (const selector of hides) expect(selector).toMatch(/\.aw-modes|\.aw-hud-group/);
    });

    it('regression: the row the rules name is the one drawn, and "All 13 questions" is not a hidden label', () => {
        render(<WorldHudPending reason="why" />);
        const row = screen.getByTestId('agent-world-hud-pending-row');
        expect(row.matches('.aw-hud-group')).toBe(true);
        const all = row.querySelector(':scope > .bf-iconbar + [data-pending-control="questions"]')!;
        expect(all.querySelector('.kg-more-words')!.textContent).toBe('All 13 questions');
        expect(all.querySelector('.bf-iconbar__label')).toBeNull();
    });

    it('regression: long All questions words shorten instead of wrapping onto a row of their own', () => {
        expect(hud('.aw-hud-group > .bf-iconbar')).toContain('flex:none');
        expect(hud('.aw-hud-slot')).toContain('min-width:0');
        expect(hud('.aw-hud-group > .bf-iconbar + *')).toContain('flex:1 1 0');
        expect(hud('.aw-hud-group .kg-more-words')).toContain('text-overflow:ellipsis');
    });

    it('regression: "All 13 questions" takes a second line in its own button instead of reading "All 13 que…"', () => {
        const words = hud('.aw-hud-group .kg-more-words');
        // The button itself is `nowrap`, inline.
        expect(words).toContain('white-space:normal');
        expect(words).toContain('-webkit-line-clamp:2');
        expect(words).toContain('display:-webkit-box');
    });
});

describe('regression: the All questions button is as tall as its words', () => {
    it('regression: its own fixed height, which two lines do not fit, gives way to a least height', () => {
        render(<WorldHudPending reason="why" />);
        const button = document.querySelector<HTMLElement>('.aw-hud-group > .bf-iconbar + [data-pending-control="questions"]')!;
        expect(button.style.height).not.toBe('');
        for (const selector of ['.aw-hud-group > .bf-iconbar + :is([data-pending-control], * [aria-haspopup])', '.aw-hud-group > .bf-iconbar + * > [aria-haspopup]']) {
            expect(hud(selector), selector).toContain('height:auto !important');
            expect(hud(selector), selector).toContain('min-height:calc(var(--kg-control,40px) - 2px)');
        }
    });
});

describe('regression: the phone guidance is a short strip', () => {
    it('regression: it takes the free width right of the 28px drawer strip, at the bottom of the stage', () => {
        const card = sign(CARD);
        expect(card).toContain('inset:auto 12px 12px 40px');
        expect(card).toContain('width:auto');
        expect(card).toContain('max-width:none');
        expect(card).not.toMatch(/overflow:hidden|max-height/);
    });

    it('regression: the words flow round the pips and wrap; none are cut', () => {
        expect(sign(`${CARD} .aw-sign__hd`)).toContain('float:inline-end');
        const words = sign(`${CARD} [role='status'] > p`);
        expect(words).toContain('display:inline');
        expect(words).toContain('overflow-wrap:anywhere');
        expect(words).not.toMatch(/nowrap|ellipsis/);
    });

    it('regression: "Site" is not drawn but still in the accessibility tree', () => {
        const title = sign(`${CARD} .aw-sign__title`);
        expect(title).toContain('clip-path:inset(50%)');
        expect(title).not.toMatch(/display:none|visibility:hidden/);
        render(<SiteSign site={{ status: 'idle', guidance: { title: 'Link a project first', body: 'Then review a folder.' } }} copy={copy} />);
        expect(screen.getByText(copy.signTitle).closest('[aria-hidden]')).toBeNull();
        expect(screen.getByRole('status').querySelectorAll(':scope > p')).toHaveLength(2);
    });

    it('regression: on a short stage it ends before the control column', () => {
        const short = '@media (max-width: 420px) and (max-height: 740px), (min-width: 421px) and (max-width: 760px) and (max-height: 820px)';
        expect(mediaDeclarations(SIGN, short, WEB + CARD)).toMatch(/inset-inline-end:calc\(var\(--aw-rail-ctl,/);
        expect(mediaDeclarations(HUD, '@media (max-width:420px)', '.aw-sign')).toContain('--aw-rail-ctl:');
    });
});

describe('regression: the editor\'s World is unchanged', () => {
    it('regression: every phone rule for the card and the question row is under the web canvas shell', () => {
        const phone = [...cssRules(SIGN), ...cssRules(HUD)].filter((rule) => rule.within.length > 0);
        const added = phone.flatMap((rule) => rule.selectors).filter((selector) => /data-guidance|\.aw-hud-(group|slot)/.test(selector));
        expect(added.length).toBeGreaterThan(0);
        for (const selector of added) expect(selector.startsWith(WEB), selector).toBe(true);
    });
});
