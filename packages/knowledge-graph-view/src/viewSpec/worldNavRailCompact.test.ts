/** The zoom rail at phone width (mockup 567): compact, tap targets >= 32px, and it never runs off a short stage. */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const css = readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'worldHud.css'), 'utf8');

/** The body of the one `@media (max-width:420px)` block (its rules hold no nested braces). */
const phoneBlock = (() => {
    const start = css.indexOf('@media (max-width:420px)');
    const open = css.indexOf('{', start);
    let depth = 0;
    for (let i = open; i < css.length; i++) {
        if (css[i] === '{') depth++;
        else if (css[i] === '}' && --depth === 0) return css.slice(open + 1, i);
    }
    return '';
})();

/** The declarations of the rule whose selector is exactly `selector`, inside the phone block. */
const phoneRule = (selector: string) => {
    const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(`(?:^|\\n|\\})\\s*${escaped}\\s*\\{([^}]*)\\}`).exec(phoneBlock)?.[1] ?? '';
};

describe('regression: the zoom rail fits a 360px phone', () => {
    it('regression: the compact control size caps a coarse pointer at 36px but never drops below a 32px tap target', () => {
        expect(phoneBlock).not.toBe('');
        expect(phoneBlock).toMatch(/--aw-rail-ctl:max\(32px, min\(var\(--bf-ctl-size,32px\), 36px\)\)/);
        const button = phoneRule('.aw-zoomrail .bf-iconbar__item');
        expect(button).toMatch(/width:var\(--aw-rail-ctl\)/);
        expect(button).toMatch(/height:var\(--aw-rail-ctl\)/);
        expect(button).toMatch(/min-width:32px/);
        expect(button).toMatch(/min-height:32px/);
    });

    it('regression: the rail collapses vertically (scrolls inside the stage) instead of overrunning it', () => {
        const column = phoneRule('.aw-zoomrail');
        expect(column).toMatch(/max-height:calc\(100% - 16px\)/);
        expect(column).toMatch(/overflow-y:auto/);
        expect(column).toMatch(/overscroll-behavior:contain/);
        expect(column).toMatch(/width:calc\(var\(--aw-rail-ctl\) \+ 8px\)/);
    });

    it('regression: the top bar clears the compact rail by the same control size', () => {
        expect(phoneRule('.aw-topbar')).toMatch(/right:calc\(var\(--aw-rail-ctl\) \+ 18px\)/);
    });
});
