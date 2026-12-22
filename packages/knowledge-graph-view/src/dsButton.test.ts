import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/** The ONE `ds-btn` rule set every World surface's buttons (the Room designer's among them) are drawn with. */
const css = readFileSync(new URL('./dsButton.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const roomCss = readFileSync(new URL('./roomDesigner/roomDesigner.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

describe('dsButton.css', () => {
    it('regression: styles the button, its small, primary and danger looks and its disabled state', () => {
        for (const selector of [':where(.ds-btn) {', ':where(.ds-btn.sm)', ':where(.ds-btn.primary)', ':where(.ds-btn.danger)', ':where(.ds-btn):disabled']) {
            expect(css, selector).toContain(selector);
        }
    });

    it('uses theme tokens only, so dark and light follow the host', () => {
        expect(css).not.toMatch(/#[0-9a-f]{3,8}\b/i);
        expect(css).not.toMatch(/rgba?\(/i);
    });

    it('is the only copy: the Room designer does not restyle ds-btn itself', () => {
        expect(roomCss).not.toContain('.ds-btn');
        expect(roomCss).not.toContain('.aw-rd-tile:disabled');
    });
});
