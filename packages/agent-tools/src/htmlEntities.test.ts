import { describe, expect, it } from 'vitest';
import { decodeEntities } from './htmlEntities.js';

describe('decodeEntities (shared by the document extractor and web_fetch)', () => {
    it('regression: &nbsp; reads as a plain space (ported from web_fetch)', () => {
        expect(decodeEntities('a&nbsp;b')).toBe('a b');
    });

    it('regression: named entities match in any case, as HTML5 reads them (ported from web_fetch)', () => {
        expect(decodeEntities('&LT;b&GT; &QUOT;x&QUOT; &AMP;')).toBe('<b> "x" &');
    });

    it('regression: &amp; is decoded last, so web_fetch reads &amp;lt; as &lt;, not <', () => {
        expect(decodeEntities('&amp;lt;')).toBe('&lt;');
    });

    it("regression: a numeric reference outside Unicode is U+FFFD in web_fetch too, and &#39; is still '", () => {
        expect(decodeEntities('a&#99999999;b')).toBe('a�b');
        expect(decodeEntities('it&#39;s')).toBe("it's");
    });
});
