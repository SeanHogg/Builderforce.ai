/**
 * The World's search (mockup 589-591), opened over the stage: ONE row, the magnifier inside the input's start and Pinpoint inside its end. It wears
 * `.aw-field`, a stacked label column (label over input); on the web's top bar that stacked the magnifier above the input and
 * the camera below it, and the tall field wrapped the bar onto a second line.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const css = readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'worldHeader.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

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

describe('the World header search', () => {
    it('regression: lays the field out as one row, outranking the stacked .aw-field column whatever the load order', () => {
        const search = lastRule('.aw-header__search.aw-field');
        expect(search.get('flex-direction')).toBe('row');
        expect(search.get('align-items')).toBe('center');
        // It is positioned (over the stage), so what stands inside its ends is measured from it.
        expect(lastRule('.aw-viewtools .aw-header__search--pop.aw-field').get('position')).toBe('absolute');
        // Two classes (0,2,0) outrank `.aw-field` (0,1,0) and `.aw-field input` (0,1,1) in either stylesheet order.
        expect(css).not.toMatch(/(^|\})\s*\.aw-header__search\s*(>|\{|input)/);
    });

    it('regression: puts the magnifier inside the input\'s start and Pinpoint inside its end, never above or below it', () => {
        expect(lastRule('.aw-header__search.aw-field > svg').get('position')).toBe('absolute');
        expect(lastRule('.aw-header__search.aw-field > svg').get('inset-inline-start')).toBeDefined();
        expect(lastRule('.aw-header__search.aw-field > .aw-pinpoint').get('position')).toBe('absolute');
        expect(lastRule('.aw-header__search.aw-field > .aw-pinpoint').get('inset-inline-end')).toBeDefined();
        // The input leaves room for both on its own line of the bar.
        expect(lastRule('.aw-header__search.aw-field input').get('padding-inline')).toBeDefined();
    });
});
