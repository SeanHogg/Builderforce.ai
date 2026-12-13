import { describe, expect, it } from 'vitest';
import { extensionOf } from './extension.js';
import { extensionOf as fromCodeMask } from './codeMask.js';
import * as parseIndex from './index.js';

describe('extensionOf', () => {
    it('regression: no dot gives an empty extension', () => {
        expect(extensionOf('Makefile')).toBe('');
        expect(extensionOf('dir/README')).toBe('');
    });
    it('regression: a dotfile has no extension', () => {
        expect(extensionOf('.env')).toBe('');
        expect(extensionOf('a/b/.gitignore')).toBe('');
    });
    it('regression: the extension is lower-cased', () => {
        expect(extensionOf('src/Main.TS')).toBe('ts');
    });
    it('regression: nested paths use the final segment and final dot', () => {
        expect(extensionOf('a.b/c/d.test.tsx')).toBe('tsx');
        expect(extensionOf('a.b/c/noext')).toBe('');
    });
    it('regression: a backslash is NOT a separator (callers normalise first)', () => {
        expect(extensionOf('a\\b\\c.ts')).toBe('ts');
        expect(extensionOf('a.b\\c')).toBe('b\\c');
    });
    it('regression: one function is exported from codeMask and the parse index', () => {
        expect(fromCodeMask).toBe(extensionOf);
        expect(parseIndex.extensionOf).toBe(extensionOf);
    });
});
