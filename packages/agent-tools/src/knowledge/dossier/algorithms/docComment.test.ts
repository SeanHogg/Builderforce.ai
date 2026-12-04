import { describe, expect, it } from 'vitest';
import { docCommentAbove, leadingDocComment } from './docComment.js';

describe('doc comments', () => {
    it('reads a file header in each style', () => {
        expect(leadingDocComment('/**\n * Totals it. Then more.\n */\ncode', 'a.ts')).toBe('Totals it.');
        expect(leadingDocComment('// A run\n// of lines\n\ncode', 'a.ts')).toBe('A run of lines');
        expect(leadingDocComment('#!/usr/bin/env python\n"""Module words."""\n', 'a.py')).toBe('Module words.');
        expect(leadingDocComment('const x = 1;', 'a.ts')).toBeUndefined();
    });

    it('reads the comment above a definition, past decorators', () => {
        expect(docCommentAbove('x\n/** Does it. */\n@Injectable()\nclass A {}', 4)).toBe('Does it.');
        expect(docCommentAbove('class A {}', 1)).toBeUndefined();
    });
});
