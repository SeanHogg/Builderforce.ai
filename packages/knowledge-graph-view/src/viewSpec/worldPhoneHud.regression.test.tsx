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
import { Seg } from '../surface/ui';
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

describe('regression: a segment\'s drawn label can be hidden without losing its name', () => {
    it('regression: Seg marks the drawn label `lbl`, and every button is named with or without it', () => {
        render(<Seg label="Questions" value="look" onPick={() => {}} items={[{ id: 'look', label: 'Look' }, { id: 'where', label: 'Where' }, { id: 'flat', label: 'Flat', labelled: true }]} />);
        const drawn = (name: string) => screen.getByRole('button', { name }).querySelector('.lbl')?.textContent;
        expect(drawn('Look')).toBe('Look');
        expect(drawn('Flat')).toBe('Flat');
        // Not drawn: its words are for assistive tech only.
        expect(drawn('Where')).toBeUndefined();
    });
});

describe('regression: the phone HUD is two rows', () => {
    it('regression: the World\'s question segment hides the pressed question\'s words; the rule names no other segment', () => {
        expect(hud('.aw-hud-group > [role=group] > [data-seg] > .lbl')).toContain('display:none');
        const hides = cssRules(HUD).filter((rule) => rule.body.includes('display:none')).flatMap((rule) => rule.selectors).filter((selector) => /\.lbl$/.test(selector));
        for (const selector of hides) expect(selector).toMatch(/\.aw-modes|\.aw-hud-group/);
    });

    it('regression: the row the rules name is the one drawn, and "All 13 questions" is not a hidden label', () => {
        render(<WorldHudPending reason="why" />);
        const row = screen.getByTestId('agent-world-hud-pending-row');
        expect(row.querySelectorAll('.aw-hud-group > [role=group] > [data-seg] > .lbl')).toHaveLength(1);
        const all = row.querySelector('[role=group] > [data-pending-control="questions"]')!;
        expect(all.querySelector('.kg-more-words')!.textContent).toBe('All 13 questions');
        expect(all.querySelector('.lbl')).toBeNull();
    });

    it('regression: long All questions words shorten instead of wrapping onto a row of their own', () => {
        expect(hud('.aw-hud-group > [role=group]')).toContain('flex-wrap:nowrap !important');
        expect(hud('.aw-hud-slot')).toContain('min-width:0');
        expect(hud('.aw-hud-group > [role=group] > div')).toContain('min-width:0');
        expect(hud('.aw-hud-group .kg-more-words')).toContain('text-overflow:ellipsis');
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
