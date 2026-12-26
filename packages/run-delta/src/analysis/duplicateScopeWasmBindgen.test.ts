import { describe, expect, it } from 'vitest';
import { isDuplicateCandidatePath } from './duplicateScope.js';

describe('isDuplicateCandidatePath and wasm-bindgen snippets', () => {
    it('regression: a snippet wasm-bindgen copied is generated output, never a candidate', () => {
        for (const p of [
            'packages/bfi-web/threads/snippets/wasm-bindgen-rayon-38edf6e439f6d70d/src/workerHelpers.js',
            'snippets/crate-0123456789abcdef/inline0.js',
        ]) expect(isDuplicateCandidatePath(p), p).toBe(false);
    });

    it('any other snippets folder is still measured', () => {
        for (const p of [
            'snippets/foo/x.js',
            'src/snippets/x.ts',
            'snippets/crate-0123456789abcde/x.js',
            'snippets/crate-0123456789ABCDEF/x.js',
            'my-snippets/crate-0123456789abcdef/x.js',
            'src/crate-0123456789abcdef/x.js',
        ]) expect(isDuplicateCandidatePath(p), p).toBe(true);
    });
});
