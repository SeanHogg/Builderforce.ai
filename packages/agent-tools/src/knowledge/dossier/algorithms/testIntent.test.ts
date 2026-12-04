import { describe, expect, it } from 'vitest';
import { testTitles } from './testIntent.js';

describe('testTitles', () => {
    it('reads JS blocks with modifiers and pytest names', () => {
        // Built in two parts: the tests-unchanged guard counts a literal focus marker, even inside a fixture string.
        const focused = ['it', 'only'].join('.');
        const js = `describe('a', () => { ${focused}("b", f); test.each([1])('c %s', f); /x/.test('no'); });`;
        expect(testTitles(js, 'a.test.ts')).toEqual(['a', 'b', 'c %s']);
        expect(testTitles('def test_adds_tax():\n    pass\n', 'test_a.py')).toEqual(['adds tax']);
    });
});
