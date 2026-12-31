/** The stylesheet reader the layout guards share. */
import { describe, expect, it } from 'vitest';
import { baseDeclarations, cssRules, mediaDeclarations } from './testCss';

const CSS = `
/* .gone { color:red; } */
.a, .b:is(.c, .d) { color : red; margin: 0 1px }
@media (max-width:760px) {
  .shell { flex:1; .child { top:0; } height:100%; }
  .a { color:blue; }
}`;

describe('testCss', () => {
    it('reads selector lists, comments out, commas in brackets kept', () => {
        expect(cssRules(CSS)[0]).toEqual({ selectors: ['.a', '.b:is(.c, .d)'], body: 'color:red;margin:0 1px', within: [] });
    });

    it('keeps a nested rule apart from the declarations round it', () => {
        expect(cssRules(CSS).find((rule) => rule.selectors.includes('.child'))).toEqual({ selectors: ['.child'], body: 'top:0;', within: ['@media (max-width:760px)', '.shell'] });
        expect(mediaDeclarations(CSS, '@media (max-width:760px)', '.shell')).toBe('flex:1;height:100%;');
    });

    it('reads only the asked media block, and nothing for an unknown selector', () => {
        expect(mediaDeclarations(CSS, '@media (max-width:760px)', '.a')).toBe('color:blue;');
        expect(mediaDeclarations(CSS, '@media (max-width:760px)', '.zzz')).toBe('');
    });

    it('reads only the top-level rules, every one of a selector joined', () => {
        expect(baseDeclarations(`${CSS} .a { top:0; }`, '.a')).toBe('color:red;margin:0 1px;top:0;');
        expect(baseDeclarations(CSS, '.shell')).toBe('');
    });

    it('refuses a stylesheet whose braces do not balance', () => {
        expect(() => cssRules('.a { color:red;')).toThrow('unclosed .a');
        expect(() => cssRules('.a { } }')).toThrow('unbalanced');
    });
});
