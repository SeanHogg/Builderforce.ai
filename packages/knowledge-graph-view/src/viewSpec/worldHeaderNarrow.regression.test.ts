/** The header on the narrowest screen: the project menu, which holds everything folded away, always has room. */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';
import { cssRules, mediaDeclarations } from '../testCss';

const css = readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'worldHeader.css'), 'utf8');
const NARROWEST = '@container aw-header (max-width:240px)';

it('regression: at twice the text size on a phone the project menu keeps a width to press, and the logo and New make the room', () => {
    expect(mediaDeclarations(css, NARROWEST, '.aw-header__project')).toContain('min-width:44px');
    for (const part of ['.aw-header__logo', '.aw-header__phone']) expect(mediaDeclarations(css, NARROWEST, part)).toContain('display:none');
});

it('regression: the narrowest header is ruled after the phone header, so its rules win', () => {
    const at = (media: string) => cssRules(css).findIndex((rule) => rule.within.includes(media));
    expect(at(NARROWEST)).toBeGreaterThan(at('@container aw-header (max-width:690px)'));
});
