import { describe, expect, it } from 'vitest';
import { baseDeclarations, cssRules, mediaDeclarations } from '../testCss';
import CSS from './roomDesigner.css?raw';

const DRAWER = ".aw-drawer[data-open='true']:has(.aw-rd)";

describe('regression: the Room design panel covered two thirds of the stage at 1280 px', () => {
    it('regression: on a desktop it takes at most 40%, and a dragged width at most 45%', () => {
        const wide = mediaDeclarations(CSS, '@media (min-width: 761px)', DRAWER);
        expect(wide).toContain('width:min(24rem,40%)');
        expect(wide).toContain('max-width:45%');
        // The drawer's own least width would win over the cap on a narrow stage.
        expect(wide).toContain('min-width:0');
    });

    it('regression: a phone keeps the whole width, so nothing outside the desktop block sizes the drawer', () => {
        expect(baseDeclarations(CSS, DRAWER)).toBe('');
        const sized = cssRules(CSS).filter((rule) => rule.selectors.some((selector) => selector.includes('.aw-drawer')));
        expect(sized.map((rule) => rule.within)).toEqual([['@media (min-width: 761px)']]);
    });
});
