/**
 * The header search (mockup 589-591): ONE row, the magnifier inside the input's start and Pinpoint inside its end. It wears
 * `.aw-field`, a stacked label column (label over input); on the web's top bar that stacked the magnifier above the input and
 * the camera below it, and the tall field wrapped the bar onto a second line.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const css = readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'agentWorldSurface.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

/** The declarations of the LAST top-level rule with exactly this selector (the one that wins at equal specificity). */
function lastRule(selector: string): Map<string, string> {
    const escaped = selector.replace(/[.*+?^${}()|[\]\\>]/g, '\\$&');
    const matches = [...css.matchAll(new RegExp(`(^|\\})\\s*${escaped}\\s*\\{([^}]*)\\}`, 'g'))];
    const body = matches.at(-1)?.[2];
    if (body === undefined) throw new Error(`no \`${selector}\` rule`);
    const out = new Map<string, string>();
    for (const [, name, value] of body.matchAll(/([\w-]+)\s*:\s*([^;]+);?/g)) out.set(name!, value!.trim());
    return out;
}

/** True when `selector`'s rule comes after the `.aw-field` column rule (so it wins over it). */
const after = (selector: string): boolean => css.lastIndexOf(`${selector} {`) > css.indexOf('.aw-field {');

describe('the World header search', () => {
    it('regression: lays the field out as one row, overriding the stacked .aw-field column', () => {
        const search = lastRule('.aw-header__search');
        expect(search.get('flex-direction')).toBe('row');
        expect(search.get('align-items')).toBe('center');
        expect(search.get('position')).toBe('relative');
        expect(after('.aw-header__search')).toBe(true);
    });

    it('regression: puts the magnifier inside the input\'s start and Pinpoint inside its end, never above or below it', () => {
        expect(lastRule('.aw-header__search > svg').get('position')).toBe('absolute');
        expect(lastRule('.aw-header__search > svg').get('inset-inline-start')).toBeDefined();
        expect(lastRule('.aw-header__search > .aw-pinpoint').get('position')).toBe('absolute');
        expect(lastRule('.aw-header__search > .aw-pinpoint').get('inset-inline-end')).toBeDefined();
        // The input leaves room for both on its own line of the bar.
        expect(lastRule('.aw-header__search input').get('padding-inline')).toBeDefined();
    });
});
